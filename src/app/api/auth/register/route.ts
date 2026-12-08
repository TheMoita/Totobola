import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import {
  createSessionToken,
  hashPassword,
  isAdminEmail,
  setSessionCookie,
} from "@/lib/auth";

const registerSchema = z.object({
  email: z.string().trim().email("Email inválido."),
  password: z
    .string()
    .min(8, "A palavra-passe deve ter pelo menos 8 caracteres."),
  displayName: z
    .string()
    .trim()
    .min(2, "O nome deve ter pelo menos 2 caracteres.")
    .max(30, "O nome pode ter no máximo 30 caracteres."),
  inviteCode: z.string().trim().min(1, "Código de convite obrigatório."),
  avatarColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Cor de avatar inválida.")
    .optional(),
});

const DEFAULT_AVATAR_COLORS = ["#10b981", "#3b82f6", "#f59e0b"];

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
        { status: 400 }
      );
    }

    const expectedInvite = process.env.INVITE_CODE?.trim();
    if (!expectedInvite || parsed.data.inviteCode !== expectedInvite) {
      return NextResponse.json(
        { error: "Código de convite inválido." },
        { status: 403 }
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const db = getDb();

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json(
        { error: "Já existe uma conta registada com esse email." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const adminFlag = isAdminEmail(normalizedEmail);
    const chosenColor =
      parsed.data.avatarColor ??
      DEFAULT_AVATAR_COLORS[
        Math.floor(Math.random() * DEFAULT_AVATAR_COLORS.length)
      ];

    const [created] = await db
      .insert(users)
      .values({
        email: normalizedEmail,
        passwordHash,
        displayName: parsed.data.displayName,
        avatarColor: chosenColor,
        isAdmin: adminFlag,
      })
      .returning({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        isAdmin: users.isAdmin,
      });

    const token = await createSessionToken(created);
    await setSessionCookie(token);

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    console.error("Erro no registo:", err);
    return NextResponse.json(
      { error: "Não foi possível criar a conta." },
      { status: 500 }
    );
  }
}
