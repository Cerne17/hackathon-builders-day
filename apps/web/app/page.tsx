import Image from "next/image";
import Link from "next/link";
import curves from "@repo/brand/logo/10_elemento_curvas.svg";
import logoDark from "@repo/brand/logo/02_logo_horizontal_fundo_escuro.svg";
import logo from "@repo/brand/logo/01_logo_horizontal.svg";

export default function Home() {
  return (
    <main className="relative flex flex-1 flex-col justify-center gap-8 overflow-hidden px-4 py-24 sm:px-16">
      <Image src={logo} alt="Do Fundo do Poço" width={240} priority className="dark:hidden" />
      <Image src={logoDark} alt="Do Fundo do Poço" width={240} priority className="hidden dark:block" />
      <p className="kicker text-sm text-text-muted">1565 X TAICOR</p>
      <h1 className="display">Monitor da mobilidade</h1>
      <Link href="/passageiro" className="btn-cta relative z-10 self-start">
        Sou passageiro
      </Link>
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
