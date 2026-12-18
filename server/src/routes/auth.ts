import { Router } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../config/db.js";
import { env } from "../config/env.js";
import { logActivity } from "../lib/activity.js";
import { requireAuth, SESSION_COOKIE_NAME, signSessionToken } from "../middleware/auth.js";
import { issueCsrfToken } from "../middleware/csrf.js";




export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid email and password are required" });
    return;
  }

  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !user.isActive || !user.passwordHash) {
    await logActivity({ action: "LOGIN_FAILED", ip: req.ip, userAgent: req.get("user-agent"), metadata: { email } });
    res.status(401).json({ error: "Invalid credentials or deactivated account" });
    return;
  }

  const valid = await argon2.verify(user.passwordHash, password);
  if (!valid) {
    await logActivity({
      userId: user.id,
      action: "LOGIN_FAILED",
      ip: req.ip,
      userAgent: req.get("user-agent"),
    });
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date(), lastActiveAt: new Date() },
  });

  const token = signSessionToken(user.id);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: env.NODE_ENV === "production" ? "none" : "lax",
    secure: env.NODE_ENV === "production",
    maxAge: 8 * 60 * 60 * 1000,
  });


  await logActivity({
    userId: user.id,
    action: "LOGIN_SUCCESS",
    ip: req.ip,
    userAgent: req.get("user-agent"),
  });

  res.json({
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });
});

authRouter.post("/logout", requireAuth, async (req, res) => {
  await logActivity({ userId: req.user?.id, action: "LOGOUT", ip: req.ip });
  res.clearCookie(SESSION_COOKIE_NAME);
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});
authRouter.get("/csrf", (_req, res) => {
  const csrfToken = issueCsrfToken(res);
  return res.json({ csrfToken });
});