import { useEffect, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, Building2, Home, ShieldCheck, Users } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { lastScreen } from '@/lib/last-screen';

export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'Casa & Apê | Finanças da casa' }, { name: 'description', content: 'Controle os gastos da casa, as parcelas e os planos para o apê em um espaço seguro para a casa.' }, { property: 'og:title', content: 'Casa & Apê | Finanças da casa' }, { property: 'og:description', content: 'O orçamento da casa e o plano para o apê, juntos e protegidos.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Index,
});

function Index() {
  const navigate = useNavigate();
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { void supabase.auth.getSession().then(({ data }) => { if (data.session) { setSignedIn(true); void navigate({ to: lastScreen(data.session.user.id), replace: true }); } }); }, [navigate]);
  return <main className="min-h-screen px-5 py-6 sm:px-10">
    <header className="mx-auto flex max-w-6xl items-center justify-between"><div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Home className="size-5" /></span><span className="font-display text-xl font-bold">Casa & Apê</span></div><Button asChild variant="outline"><Link to="/auth">{signedIn ? 'Abrir minha casa' : 'Entrar'}</Link></Button></header>
    <section className="mx-auto grid max-w-6xl items-center gap-12 py-16 lg:grid-cols-[1.2fr_.8fr] lg:py-24">
      <div><p className="eyebrow">Finanças da casa, sem complicar</p><h1 className="mt-5 max-w-3xl font-display text-4xl font-semibold leading-[1.12] sm:text-6xl">A casa organizada.<br />O apê mais perto.</h1><p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">Um espaço privado para a casa acompanhar gastos, parcelas e cada passo até a conquista do apartamento.</p><div className="mt-8 flex flex-col gap-3 sm:flex-row"><Button asChild size="lg"><Link to="/auth">Entrar na minha casa<ArrowRight /></Link></Button><Button asChild size="lg" variant="outline"><Link to="/auth" search={{ modo: 'cadastro' }}>Criar minha conta</Link></Button></div><p className="mt-5 flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4" />Acesso por senha e autenticador opcional.</p></div>
      <div className="panel overflow-hidden"><div className="bg-primary p-7 text-primary-foreground"><p className="eyebrow !text-primary-foreground/70">Um plano para toda a casa</p><p className="mt-3 font-display text-2xl font-semibold">Decisões claras começam com números visíveis.</p></div><div className="space-y-6 p-7"><div className="flex gap-4"><span className="empty-icon !size-11 shrink-0"><Users className="size-5" /></span><div><h2 className="font-semibold">Privacidade para cada pessoa</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">Gastos da casa compartilhados e despesas pessoais protegidas.</p></div></div><div className="flex gap-4"><span className="empty-icon !size-11 shrink-0"><Building2 className="size-5" /></span><div><h2 className="font-semibold">O apê entra no orçamento</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">Compromissos, obra e previsões no mesmo panorama.</p></div></div></div></div>
    </section>
  </main>;
}
