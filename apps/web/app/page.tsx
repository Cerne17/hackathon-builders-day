import Image from "next/image";
import Link from "next/link";
import curves from "@repo/brand/logo/10_elemento_curvas.svg";
import logoDark from "@repo/brand/logo/02_logo_horizontal_fundo_escuro.svg";
import logo from "@repo/brand/logo/01_logo_horizontal.svg";
import ratoDeOnibus from "@repo/brand/rato-de-onibus/logo-opcao-1.png";
import { AtalhoModoDev } from "@/components/modo-dev";
import { operadorSemLoginLigado } from "@/lib/modo-dev";

export default function Home() {
  return (
    <main className="relative flex flex-1 flex-col justify-center gap-8 overflow-hidden px-4 py-24 sm:px-16">
      <Image src={logo} alt="Do Fundo do Poço" width={240} priority className="dark:hidden" />
      <Image src={logoDark} alt="Do Fundo do Poço" width={240} priority className="hidden dark:block" />
      <p className="kicker text-sm text-text-muted">1565 X TAICOR</p>
      <h1 className="display">Monitor da mobilidade</h1>
      <div className="relative z-10 flex flex-col gap-4 sm:flex-row">
        <Link href="/passageiro" className="flex w-fit items-center gap-4 rounded-lg border border-surface-2 bg-surface p-3 pr-6">
          <Image src={ratoDeOnibus} alt="Rato de Ônibus" width={96} className="rounded-md" />
          <span className="flex flex-col gap-2">
            <b className="text-lg font-extrabold">App do passageiro</b>
            <span className="btn-cta w-fit">Sou passageiro</span>
          </span>
        </Link>
        {/* /operador sends signed-out visitors to /entrar, and sign-in sends operators back here. */}
        <Link href="/operador" className="flex w-fit flex-col justify-center gap-2 rounded-lg border border-surface-2 bg-surface p-3 px-6">
          <b className="text-lg font-extrabold">Painel do operador</b>
          <span className="text-sm text-text-muted">SMTR · fila de incidentes e mapa (desktop)</span>
          <span className="w-fit rounded-md border-2 border-text px-4 py-2 text-sm font-bold">Sou operador</span>
        </Link>
      </div>
      {operadorSemLoginLigado() && <AtalhoModoDev />}
      <Link href="/conta" className="relative z-10 w-fit font-semibold text-verde underline">Minha conta</Link>
      <Image
        src={curves}
        alt=""
        aria-hidden
        className="pointer-events-none absolute left-0 bottom-0 w-[min(32rem,80vw)]"
      />
    </main>
  );
}

