import { useEffect, useRef } from "react";
import { Link, useParams } from "wouter";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

// EPIC-034 C-1 (item 8): link enviado ao e-mail NOVO quando a pessoa troca o e-mail de login em "Meu perfil".
// A confirmação roda ao abrir a página (sem botão novo); a troca derruba as sessões antigas, então a pessoa entra de
// novo com o e-mail novo.
export default function ConfirmarEmail() {
  const { token } = useParams();
  const utils = trpc.useUtils();
  const confirmar = trpc.user.confirmarTrocaEmail.useMutation({
    onSuccess: () => utils.auth.me.invalidate(),
  });
  const enviado = useRef(false);

  useEffect(() => {
    if (enviado.current || !token) return;
    enviado.current = true;
    confirmar.mutate({ token });
  }, [token, confirmar]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#1A2332] px-4 pb-8 pt-20 text-gray-100">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold tracking-tight text-[#C9A961]">Prospecta Empreendimentos</h1>
          <p className="text-gray-400 text-xs uppercase tracking-[0.3em]">Confirmar e-mail</p>
        </div>
        <Card className="border-[#C9A961]/20 bg-[#2C3E50] text-white">
          {confirmar.isSuccess ? (
            <CardContent className="space-y-3 py-10 text-center">
              <CheckCircle2 size={40} className="mx-auto text-green-400" />
              <p className="text-sm text-gray-300">
                E-mail de acesso trocado para <strong>{confirmar.data.email}</strong>. Entre de novo com o e-mail novo.
              </p>
              <Link href="/login" className="text-sm font-semibold text-[#C9A961] underline">Ir para o login</Link>
            </CardContent>
          ) : confirmar.isError || !token ? (
            <CardContent className="space-y-3 py-10 text-center">
              <AlertCircle size={36} className="mx-auto text-red-400" />
              <p role="alert" className="text-sm text-gray-200">
                {confirmar.error?.message ?? "Link de confirmação inválido ou expirado."}
              </p>
            </CardContent>
          ) : (
            <CardContent className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-[#C9A961]" />
            </CardContent>
          )}
        </Card>
      </div>
    </div>
  );
}
