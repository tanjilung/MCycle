import { AuditAction } from "@prisma/client";
import { fail, ok } from "@/lib/api";
import { getCurrentUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return fail("Unauthorized", 401);
  }

  const { id } = await params;

  const passkey = await prisma.passkeyCredential.findFirst({
    where: { id, userId },
  });
  if (!passkey) {
    return fail("Passkey not found", 404);
  }

  await prisma.passkeyCredential.delete({ where: { id } });

  await prisma.auditLog.create({
    data: {
      userId,
      action: AuditAction.PASSKEY_REMOVED,
      metadata: { passkeyId: id },
    },
  });

  return ok({ deleted: true });
}
