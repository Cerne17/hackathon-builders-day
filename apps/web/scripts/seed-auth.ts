import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { and, authAccount, authUser, createDb, eq } from "@repo/db";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { z } from "zod";

const localEnv = new URL("../.env.local", import.meta.url);
if (existsSync(localEnv)) process.loadEnvFile(localEnv);

const schema = z.object({
  DEMO_OPERADOR_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
  DEMO_OPERADOR_SENHA: z.string().min(8).max(128),
  DEMO_PASSAGEIRO_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
  DEMO_PASSAGEIRO_SENHA: z.string().min(8).max(128),
});

async function seed() {
  const env = schema.safeParse(process.env);
  if (!env.success) {
    throw new Error(`Revise as variáveis do seed: ${env.error.issues.map((i) => i.path.join(".")).join(", ")}.`);
  }
  const { DEMO_OPERADOR_EMAIL, DEMO_OPERADOR_SENHA, DEMO_PASSAGEIRO_EMAIL, DEMO_PASSAGEIRO_SENHA } = env.data;
  if (DEMO_OPERADOR_EMAIL === DEMO_PASSAGEIRO_EMAIL || DEMO_OPERADOR_SENHA === DEMO_PASSAGEIRO_SENHA) {
    throw new Error("Use e-mails e senhas diferentes para as duas contas de demonstração.");
  }

  const db = createDb();
  const contas = [
    { papel: "operador", name: "Operador de demonstração", email: DEMO_OPERADOR_EMAIL, senha: DEMO_OPERADOR_SENHA },
    { papel: "passageiro", name: "Passageiro de demonstração", email: DEMO_PASSAGEIRO_EMAIL, senha: DEMO_PASSAGEIRO_SENHA },
  ] as const;

  for (const { papel, name, email, senha } of contas) {
    const [existente] = await db.select({ papel: authUser.papel, senha: authAccount.password })
      .from(authUser)
      .leftJoin(authAccount, and(eq(authAccount.userId, authUser.id), eq(authAccount.providerId, "credential")))
      .where(eq(authUser.email, email))
      .limit(1);

    if (existente) {
      if (existente.papel !== papel || !existente.senha || !await verifyPassword({ hash: existente.senha, password: senha })) {
        throw new Error(`O e-mail de demonstração de ${papel} já está em uso. Revise as credenciais antes de tentar novamente.`);
      }
      continue;
    }

    const userId = randomUUID();
    const password = await hashPassword(senha);
    await db.batch([
      db.insert(authUser).values({ id: userId, papel, name, email }),
      db.insert(authAccount).values({ id: randomUUID(), accountId: userId, providerId: "credential", userId, password }),
    ]);
  }
  console.log("Contas de demonstração prontas.");
}

seed().catch((erro: unknown) => {
  console.error(erro instanceof Error && !("cause" in erro)
    ? erro.message
    : "Falha ao gravar as contas de demonstração. Confira a conexão e as migrations do banco.");
  process.exitCode = 1;
});
