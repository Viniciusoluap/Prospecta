import { Suspense, lazy } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Redirect, Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AdminRoute } from "./components/AdminRoute";
import Home from "./pages/Home";
import Sorteios from "./pages/Sorteios";
import ComprarBilhete from "./pages/ComprarBilhete";
import Produtos from "./pages/Produtos";
import Admin from "./pages/Admin";
import ConverterProduto from "./pages/ConverterProduto";
import ComoFunciona from "./pages/ComoFunciona";
import ComprarUtef from "./pages/ComprarUtef";
import ProjetosOrcamentos from "./pages/ProjetosOrcamentos";
import AdminObras from "./pages/AdminObras";
import ObraDetalhes from "./pages/ObraDetalhes";
import NovaObra from "./pages/NovaObra";
import AdminEditarObra from "./pages/AdminEditarObra";
import AdminOrcamentos from "./pages/AdminOrcamentos";
import Regulamento from "./pages/Regulamento";
import TermosDeUso from "./pages/TermosDeUso";
import PoliticaDePrivacidade from "./pages/PoliticaDePrivacidade";
import FAQ from "./pages/FAQ";
import AdminDashboard from "./pages/AdminDashboard";
import AdminEmails from "./pages/AdminEmails";
import Notificacoes from "./pages/Notificacoes";
import ConfiguracoesPagamento from "./pages/admin/ConfiguracoesPagamento";
import AdminCRM from "./pages/admin/AdminCRM";
import AdminLeadDetail from "./pages/admin/AdminLeadDetail";
import AdminTarefasAgenda from "./pages/admin/AdminTarefasAgenda";
import AdminComissoes from "./pages/admin/AdminComissoes";
import AdminProjetos from "./pages/admin/AdminProjetos";
import AdminMapa from "./pages/admin/AdminMapa";
import AdminRegularizacoes from "./pages/admin/AdminRegularizacoes";
import AdminWhatsApp from "./pages/admin/AdminWhatsApp";
import AdminCentralVendas from "./pages/admin/AdminCentralVendas";
import AdminMaquete3D from "./pages/admin/AdminMaquete3D";
import MaquetePublica from "./pages/MaquetePublica";
import AdminBpo from "./pages/admin/AdminBpo";
import AdminObraMedicoes from "./pages/admin/AdminObraMedicoes";
import AdminAvaliacoes from "./pages/admin/AdminAvaliacoes";
import AdminAvaliacaoDetail from "./pages/admin/AdminAvaliacaoDetail";
import AdminAvaliacaoEditar from "./pages/admin/AdminAvaliacaoEditar";
import AdminAvaliacaoLaudo from "./pages/admin/AdminAvaliacaoLaudo";
import AdminAvaliacoesLaudosLote from "./pages/admin/AdminAvaliacoesLaudosLote";
import Imoveis from "./pages/Imoveis";
import ImovelDetalhes from "./pages/ImovelDetalhes";
import AdminImoveisHub from "./pages/admin/AdminImoveisHub";
import AdminImovelForm from "./pages/admin/AdminImovelForm";
import AdminIncorporacao from "./pages/admin/AdminIncorporacao";
import AdminIncorporacaoDetail from "./pages/admin/AdminIncorporacaoDetail";
import AdminFinanciamentos from "./pages/admin/AdminFinanciamentos";
import AdminJuridico from "./pages/admin/AdminJuridico";
import AdminConfiguracoes from "./pages/admin/AdminConfiguracoes";
import AdminIntegracoes from "./pages/admin/AdminIntegracoes";
import Servicos from "./pages/Servicos";
import Sobre from "./pages/Sobre";
import Contato from "./pages/Contato";
import Cursos from "./pages/Cursos";
import Instituto from "./pages/Instituto";
import InstalarApp from "./pages/InstalarApp";
import Perfil from "./pages/Perfil";
import SimuladorFinanciamento from "./pages/SimuladorFinanciamento";
import WhatsAppFloat from "./components/WhatsAppFloat";
import Login from "./pages/Login";
import DefinirSenha from "./pages/DefinirSenha";
import ConfirmarEmail from "./pages/ConfirmarEmail";
import TermoConsentimento from "./pages/TermoConsentimento";
import { ConsentimentoNoLogin } from "./components/consentimento/ConsentimentoNoLogin";
import Portal from "./pages/Portal";
import { PortalRoute } from "./components/PortalRoute";
import { GlobalBackButton } from "./components/GlobalBackButton";
import { BarraEnvioGlobal } from "./components/BarraEnvio";
import BrokerPortal from "./pages/BrokerPortal";
import EmpreiteiroPortal from "./pages/EmpreiteiroPortal";
import { BrokerRoute } from "./components/BrokerRoute";
import { LegacyRedirect } from "./components/LegacyRedirect";

// EPIC-028: prévia do gerador da maquete (carregada sob demanda).
const MaqueteDemo = lazy(() => import("./pages/MaqueteDemo"));
// EPIC-028 (Etapa 4): página pública do lote (carregada sob demanda).
const MaqueteLote = lazy(() => import("./pages/MaqueteLote"));

function Router() {
  // make sure to consider if you need authentication for certain routes
  return (
    <Switch>
      <Route path="/login" component={Login} />
      <Route path="/definir-senha/:token" component={DefinirSenha} />
      <Route path="/confirmar-email/:token" component={ConfirmarEmail} />
      <Route path="/termo-de-consentimento" component={TermoConsentimento} />
      <Route path="/portal/*">
        <PortalRoute>
          <Portal />
        </PortalRoute>
      </Route>
      <Route path="/portal">
        <PortalRoute>
          <Portal />
        </PortalRoute>
      </Route>
      <Route path="/corretor/*">
        <BrokerRoute>
          <BrokerPortal />
        </BrokerRoute>
      </Route>
      <Route path="/corretor">
        <BrokerRoute>
          <BrokerPortal />
        </BrokerRoute>
      </Route>
      <Route path="/empreiteiro/obras/editar/:id">
        <AdminEditarObra modo="empreiteiro" />
      </Route>
      <Route path="/empreiteiro/obras/:id">
        <ObraDetalhes empreiteiro />
      </Route>
      <Route path="/empreiteiro">
        <EmpreiteiroPortal />
      </Route>
      <Route path={"/"} component={Home} />
      <Route path="/sorteios" component={Sorteios} />
      <Route path="/comprar-bilhete/:id" component={ComprarBilhete} />
      <Route path="/produtos" component={Produtos} />
      <Route path="/imoveis" component={Imoveis} />
      <Route path="/imoveis/:slug" component={ImovelDetalhes} />
      <Route path="/servicos" component={Servicos} />
      <Route path="/sobre" component={Sobre} />
      <Route path="/contato" component={Contato} />
      <Route path="/mercado"><Redirect to="/imoveis" /></Route>
      <Route path="/cursos" component={Cursos} />
      <Route path="/instituto" component={Instituto} />
      <Route path="/instalar-aplicativo" component={InstalarApp} />
      <Route path="/meus-bilhetes">
        <PortalRoute>
          <LegacyRedirect to="/portal/bilhetes" />
        </PortalRoute>
      </Route>
      <Route path="/meu-saldo">
        <PortalRoute>
          <LegacyRedirect to="/portal/saldo" />
        </PortalRoute>
      </Route>
      <Route path="/perfil">
        <ProtectedRoute>
          <Perfil />
        </ProtectedRoute>
      </Route>
      <Route path="/admin">
        <AdminRoute allowStaffHome>
          <Admin />
        </AdminRoute>
      </Route>
      {/* A Central Administrativa do colaborador virou o próprio Painel (17/10/2026). */}
      <Route path="/admin/acesso">
        <Redirect to="/admin" />
      </Route>
      <Route path="/converter-produto/:id">
        <ProtectedRoute>
          <ConverterProduto />
        </ProtectedRoute>
      </Route>
      <Route path="/como-funciona" component={ComoFunciona} />
      <Route path="/minhas-conversoes">
        <PortalRoute>
          <LegacyRedirect to="/portal/conversoes" />
        </PortalRoute>
      </Route>
      <Route path="/comprar-utef" component={ComprarUtef} />
      <Route path="/projetos-orcamentos" component={ProjetosOrcamentos} />
      <Route path="/obras">
        <PortalRoute>
          <LegacyRedirect to="/portal/obras" />
        </PortalRoute>
      </Route>
      <Route path="/obras/nova">
        <PortalRoute>
          <LegacyRedirect to="/portal/obras" />
        </PortalRoute>
      </Route>
      <Route path="/obras/:id">
        <PortalRoute>
          <LegacyRedirect to="/portal/obras" />
        </PortalRoute>
      </Route>
      <Route path="/admin/obras">
        <AdminRoute module="obras">
          <AdminObras />
        </AdminRoute>
      </Route>
      <Route path="/admin/obras/nova">
        <AdminRoute module="obras">
          <NovaObra />
        </AdminRoute>
      </Route>
      <Route path="/admin/obras/editar/:id">
        <AdminRoute module="obras">
          <AdminEditarObra />
        </AdminRoute>
      </Route>
      <Route path="/admin/obras/:id/medicoes">
        <AdminRoute module="obras">
          <AdminObraMedicoes />
        </AdminRoute>
      </Route>
      <Route path="/admin/obras/:id">
        <AdminRoute module="obras">
          <ObraDetalhes admin />
        </AdminRoute>
      </Route>
      <Route path="/admin/orcamentos">
        <AdminRoute module="projetos">
          <AdminOrcamentos />
        </AdminRoute>
      </Route>
      <Route path="/admin/dashboard">
        <AdminRoute module="painelGerencial">
          <AdminDashboard />
        </AdminRoute>
      </Route>
      <Route path="/admin/emails">
        <AdminRoute>
          <AdminEmails />
        </AdminRoute>
      </Route>
      <Route path="/admin/configuracoes-pagamento">
        <AdminRoute>
          <ConfiguracoesPagamento />
        </AdminRoute>
      </Route>
      <Route path="/admin/crm/:id">
        <AdminRoute module="crm">
          <AdminLeadDetail />
        </AdminRoute>
      </Route>
      <Route path="/admin/crm">
        <AdminRoute module="crm">
          <AdminCRM />
        </AdminRoute>
      </Route>
      <Route path="/admin/contabilidade">
        <AdminRoute module="bpo">
          <AdminBpo initialTab="contabilidade" />
        </AdminRoute>
      </Route>
      {/* Compatibilidade temporária para favoritos antigos; não aparece mais na interface. */}
      <Route path="/admin/financeiro">
        <AdminRoute module="bpo">
          <AdminBpo initialTab="contabilidade" />
        </AdminRoute>
      </Route>
      <Route path="/admin/tarefas">
        <AdminRoute module="agenda">
          <AdminTarefasAgenda initialView="tarefas" />
        </AdminRoute>
      </Route>
      {/* EPIC-023: a tela "Corretores" foi unificada em "Usuários e acesso"; favoritos antigos caem lá. */}
      <Route path="/admin/corretores"><Redirect to="/admin/configuracoes?perfil=corretor" /></Route>
      <Route path="/admin/agenda">
        <AdminRoute module="agenda">
          <AdminTarefasAgenda initialView="agenda" />
        </AdminRoute>
      </Route>
      <Route path="/admin/tarefas-agenda">
        <AdminRoute module="agenda">
          <AdminTarefasAgenda />
        </AdminRoute>
      </Route>
      <Route path="/admin/comissoes">
        <AdminRoute module="comissoes">
          <AdminComissoes />
        </AdminRoute>
      </Route>
      <Route path="/admin/projetos">
        <AdminRoute module="projetos">
          <AdminProjetos />
        </AdminRoute>
      </Route>
      <Route path="/admin/mapa">
        <AdminRoute module="mapa">
          <AdminMapa />
        </AdminRoute>
      </Route>
      <Route path="/admin/whatsapp">
        <AdminRoute module="whatsapp">
          <AdminWhatsApp />
        </AdminRoute>
      </Route>
      {/* Central de Vendas (12/11/2026): módulo do CRM; configurações só do admin. */}
      <Route path="/admin/central-vendas">
        <AdminRoute module="crm">
          <AdminCentralVendas />
        </AdminRoute>
      </Route>
      {/* Link público da maquete entregue ao cliente (só maquete publicada pelo admin). */}
      {/* EPIC-028 (Etapa 4): página pública do lote, /maquete/<empreendimento>/<lote>-<código> (dois segmentos; o link
          antigo, logo abaixo, tem um só e continua igual). */}
      <Route path="/maquete/:empreendimento/:lote">
        <Suspense fallback={null}><MaqueteLote /></Suspense>
      </Route>
      <Route path="/maquete/:token" component={MaquetePublica} />
      {/* EPIC-028 (Etapa 2): prévia do gerador a partir do JSON-fonte do repositório, sem banco (não é a rota pública do lote). */}
      <Route path="/maquete-demo/:planta">
        <Suspense fallback={null}><MaqueteDemo /></Suspense>
      </Route>
      {/* Maquete 3D (EPIC-022, 14/11/2026): exclusivo do Prospecta. */}
      <Route path="/admin/maquete-3d">
        <AdminRoute module="maquete3d">
          <AdminMaquete3D />
        </AdminRoute>
      </Route>
      <Route path="/admin/maquete-3d/:id/3d">
        <AdminRoute module="maquete3d">
          <AdminMaquete3D />
        </AdminRoute>
      </Route>
      <Route path="/admin/maquete-3d/:id">
        <AdminRoute module="maquete3d">
          <AdminMaquete3D />
        </AdminRoute>
      </Route>
      <Route path="/admin/bpo">
        <AdminRoute module="bpo">
          <AdminBpo />
        </AdminRoute>
      </Route>
      <Route path="/admin/regularizacoes">
        <AdminRoute module="regularizacao">
          <AdminRegularizacoes />
        </AdminRoute>
      </Route>
      <Route path="/admin/agregador">
        <AdminRoute module="imoveis">
          <Redirect to="/admin/imoveis" />
        </AdminRoute>
      </Route>
      <Route path="/admin/relatorios">
        <AdminRoute module="bpo">
          <AdminBpo initialTab="relatorios" />
        </AdminRoute>
      </Route>
      <Route path="/admin/avaliacoes/laudos">
        <AdminRoute module="avaliacoes">
          <AdminAvaliacoesLaudosLote />
        </AdminRoute>
      </Route>
      <Route path="/admin/avaliacoes/:id/editar">
        <AdminRoute module="avaliacoes">
          <AdminAvaliacaoEditar />
        </AdminRoute>
      </Route>
      <Route path="/admin/avaliacoes/:id/laudo">
        <AdminRoute module="avaliacoes">
          <AdminAvaliacaoLaudo />
        </AdminRoute>
      </Route>
      <Route path="/admin/avaliacoes/:id">
        <AdminRoute module="avaliacoes">
          <AdminAvaliacaoDetail />
        </AdminRoute>
      </Route>
      <Route path="/admin/avaliacoes">
        <AdminRoute module="avaliacoes">
          <AdminAvaliacoes />
        </AdminRoute>
      </Route>
      <Route path="/admin/imoveis/novo">
        <AdminRoute module="imoveis">
          <AdminImovelForm />
        </AdminRoute>
      </Route>
      <Route path="/admin/imoveis/:id/editar">
        <AdminRoute module="imoveis">
          <AdminImovelForm />
        </AdminRoute>
      </Route>
      <Route path="/admin/imoveis">
        <AdminRoute module="imoveis">
          <AdminImoveisHub />
        </AdminRoute>
      </Route>
      <Route path="/admin/incorporacao/:id">
        <AdminRoute module="incorporacao">
          <AdminIncorporacaoDetail />
        </AdminRoute>
      </Route>
      <Route path="/admin/incorporacao">
        <AdminRoute module="incorporacao">
          <AdminIncorporacao />
        </AdminRoute>
      </Route>
      <Route path="/admin/financiamentos">
        <AdminRoute module="financiamentos">
          <AdminFinanciamentos />
        </AdminRoute>
      </Route>
      <Route path="/admin/juridico">
        <AdminRoute module="juridico">
          <AdminJuridico />
        </AdminRoute>
      </Route>
      <Route path="/admin/configuracoes">
        <AdminRoute>
          <AdminConfiguracoes />
        </AdminRoute>
      </Route>
      <Route path="/admin/integracoes">
        <AdminRoute>
          <AdminIntegracoes />
        </AdminRoute>
      </Route>
      <Route path="/notificacoes">
        <ProtectedRoute>
          <Notificacoes />
        </ProtectedRoute>
      </Route>
      <Route path="/regulamento" component={Regulamento} />
      <Route path="/termos-de-uso" component={TermosDeUso} />
      <Route
        path="/politica-de-privacidade"
        component={PoliticaDePrivacidade}
      />
      <Route path="/faq" component={FAQ} />
      <Route path="/simulador" component={SimuladorFinanciamento} />
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
        // switchable
      >
        <TooltipProvider>
          <Toaster />
          <Router />
          <GlobalBackButton />
          <BarraEnvioGlobal />
          <WhatsAppFloat />
          <ConsentimentoNoLogin />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
