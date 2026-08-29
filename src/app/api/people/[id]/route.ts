import { fail, ok } from "@/lib/api";
import { getCurrentUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  if (!userId) return fail("Unauthorized", 401);

  const { id } = await params;

  const person = await prisma.managedPerson.findFirst({
    where: { id, userId },
  });

  if (!person) {
    return fail("Person not found", 404);
  }

  // Prevent deleting the last person
  const count = await prisma.managedPerson.count({ where: { userId } });
  if (count <= 1) {
    return fail("Cannot delete the only person", 400);
  }

  await prisma.managedPerson.delete({ where: { id } });

  return ok({ deleted: true });
}
