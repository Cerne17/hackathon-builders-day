import Image from "next/image";
import curves from "@repo/brand/logo/10_elemento_curvas.svg";
import logoDark from "@repo/brand/logo/02_logo_horizontal_fundo_escuro.svg";
import logo from "@repo/brand/logo/01_logo_horizontal.svg";

export default function Pitch() {
  return (
    <main className="relative flex flex-1 flex-col justify-center gap-8 overflow-hidden px-4 py-24 sm:px-16">
      <Image src={logo} alt="Do Fundo do Poço" width={240} priority className="dark:hidden" />
      <Image src={logoDark} alt="Do Fundo do Poço" width={240} priority className="hidden dark:block" />
      <p className="eyebrow">
        <b>01</b> / Pitch
      </p>
      <h1 className="display">Do fundo do poço ao protótipo</h1>
      <p className="max-w-xl text-lg text-text-muted">
        1565 X TAICOR — o pitch sobe aqui em breve.
      </p>
      <Image
        src={curves}
        alt=""
        aria-hidden
        className="pointer-events-none absolute left-0 bottom-0 w-[min(32rem,80vw)]"
      />
    </main>
  );
}
