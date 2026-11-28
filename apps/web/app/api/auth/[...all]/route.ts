import { connection } from "next/server";
import { getAuth } from "@/lib/auth";

async function autenticar(request: Request) {
  await connection();
  return getAuth().handler(request);
}

export { autenticar as GET, autenticar as POST };
