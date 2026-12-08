import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import {
  isVapidConfigured,
  sendPushToUser,
} from "@/lib/notifications/web-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const user = await requireSessionUser();

    if (!isVapidConfigured()) {
      return NextResponse.json(
        { error: "Notificações push não configuradas no servidor (VAPID)." },
        { status: 503 }
      );
    }

    const result = await sendPushToUser(user.id, {
      title: "Totobola dos Amigos • Teste",
      body: `Olá ${user.displayName}! As notificações estão a funcionar neste dispositivo.`,
      url: "/",
      tag: `test-push-${user.id}`,
    });

    if (result.totalDevices === 0) {
      return NextResponse.json(
        { error: "Este utilizador ainda não tem dispositivos subscritos." },
        { status: 400 }
      );
    }

    if (result.sentCount === 0) {
      return NextResponse.json(
        {
          error:
            "Não foi possível entregar a notificação de teste. Tenta reativar as notificações.",
          ...result,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleRouteError(
      err,
      "Não foi possível enviar a notificação de teste."
    );
  }
}
