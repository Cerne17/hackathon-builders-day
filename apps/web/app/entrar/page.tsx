import { operadorSemLoginLigado } from "@/lib/modo-dev";
import { AtalhoModoDev } from "@/components/modo-dev";
import { FormularioConta } from "../conta/formulario";

export default function Entrar() {
  return <FormularioConta extra={operadorSemLoginLigado() ? <AtalhoModoDev /> : undefined} />;
}
