import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  DollarSign,
  Calendar,
  Users,
  Clock,
  CheckCircle2,
  AlertCircle,
  PlayCircle,
  Scissors,
  Crown,
  Building2,
  ChevronRight,
  ArrowUpRight,
  Percent,
  BarChart3,
  BarChart2,
  CalendarDays,
  Sparkles,
  AreaChart as AreaChartIcon,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { WeeklyPerformanceChart } from './WeeklyPerformanceChart';
import { FinancialDashboard } from './FinancialDashboard';
import { IndicatorSummary } from './IndicatorSummary';
import { MonthlyGoalCard } from './MonthlyGoalCard';
import { ReportsManager } from '../reports/ReportsManager';
import { TopPerformersRanking } from './TopPerformersRanking';
import {
  STUDIO_TIME_ZONE,
  addDaysToDate,
  getDaysInMonth,
  getTodayDateString,
  toStudioDateString,
} from '../../utils/date';
import {
  comandaInvolvesProfessional,
  getComandaRevenueForProfessional,
  isAppointmentCoveredByClosedComanda,
} from '../../utils/commissions';
import { getComandaCashDate } from '../../utils/financialMetrics';
import { fromCents, toCents } from '../../utils/money';

type ConsolidatedPeriod = '7d' | '30d' | '90d' | '6m' | '12m';
type ConsolidatedChartMode = 'area' | 'barras';

const formatBRL = (value: number): string =>
  (Number.isFinite(value) ? value : 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const MONTH_ABBR_PT = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

export const ExecutiveDashboard: React.FC = () => {
  const {
    currentBusiness,
    managedBusinesses,
    currentRole,
    currentProfessional,
    appointments,
    activeAppointments,
    professionals,
    activeProfessionals,
    services,
    activeServices,
    comandas,
    activeComandas,
    activeClients,
    setActiveTab,
    setIsNewAppointmentModalOpen,
    setIsNewStudioModalOpen,
    setIsPlansModalOpen,
    updateAppointmentStatus,
  } = useApp();

  const todayStr = getTodayDateString();

  const todayAppointments = useMemo(() => {
    return activeAppointments.filter(
      (a) => toStudioDateString(a.date) === todayStr && a.status !== 'cancelado'
    );
  }, [activeAppointments, todayStr]);

  const [dashboardView, setDashboardView] = useState<'operacional' | 'relatorios'>('operacional');
  const [consolidatedPeriod, setConsolidatedPeriod] = useState<ConsolidatedPeriod>('30d');
  const [consolidatedChartMode, setConsolidatedChartMode] = useState<ConsolidatedChartMode>('area');
  const [consolidatedScope, setConsolidatedScope] = useState<'unidade' | 'rede'>('unidade');

  // Escopo efetivo de dados para o gráfico consolidado por período
  const consolidatedDataSource = useMemo(() => {
    const isNetwork = consolidatedScope === 'rede' && managedBusinesses.length > 1 && currentRole !== 'profissional';
    const allowedBizIds = isNetwork
      ? new Set(managedBusinesses.map((b) => b.id))
      : new Set(currentBusiness ? [currentBusiness.id] : []);

    const scopedComandasRaw = isNetwork
      ? comandas.filter((c) => allowedBizIds.has(c.businessId))
      : activeComandas;
    const scopedAppointmentsRaw = isNetwork
      ? appointments.filter((a) => allowedBizIds.has(a.businessId))
      : activeAppointments;
    const scopedServices = isNetwork ? services : activeServices;
    const scopedProfessionals = isNetwork ? professionals : activeProfessionals;

    if (currentRole === 'profissional' && currentProfessional) {
      return {
        comandas: scopedComandasRaw.filter((c) =>
          comandaInvolvesProfessional(c, currentProfessional.id)
        ),
        appointments: scopedAppointmentsRaw.filter(
          (a) => a.professionalId === currentProfessional.id
        ),
        services: scopedServices,
        professionals: scopedProfessionals,
        isNetwork: false,
      };
    }

    return {
      comandas: scopedComandasRaw,
      appointments: scopedAppointmentsRaw,
      services: scopedServices,
      professionals: scopedProfessionals,
      isNetwork,
    };
  }, [
    consolidatedScope,
    managedBusinesses,
    currentRole,
    currentBusiness,
    comandas,
    activeComandas,
    appointments,
    activeAppointments,
    services,
    activeServices,
    professionals,
    activeProfessionals,
    currentProfessional,
  ]);

  // Agregação do faturamento consolidado por período para o Recharts
  const consolidatedPeriodAnalysis = useMemo(() => {
    const {
      comandas: srcComandas,
      appointments: srcAppointments,
      services: srcServices,
      professionals: srcPros,
    } = consolidatedDataSource;

    const isProView = currentRole === 'profissional' && Boolean(currentProfessional);
    const closedComandas = srcComandas.filter((c) => c.status === 'fechada');
    const validAppointments = srcAppointments.filter((a) => a.status !== 'cancelado');

    const getComandaAmountCents = (cmd: typeof srcComandas[number]) => {
      if (isProView && currentProfessional) {
        return Math.max(
          0,
          toCents(
            getComandaRevenueForProfessional(cmd, currentProfessional.id, srcServices, srcPros)
              .revenue
          )
        );
      }
      return Math.max(0, toCents(cmd.total || 0));
    };

    const getComandaDate = (cmd: typeof srcComandas[number]) => getComandaCashDate(cmd);

    // Define os buckets do período selecionado
    interface BucketDef {
      key: string;
      label: string;
      fullLabel: string;
      startDate: string;
      endDate: string;
    }

    const buckets: BucketDef[] = [];
    const todayParts = todayStr.split('-').map(Number);

    let periodStartStr = todayStr;
    let prevStartStr = todayStr;
    let prevEndStr = todayStr;

    if (consolidatedPeriod === '7d' || consolidatedPeriod === '30d') {
      const totalDays = consolidatedPeriod === '7d' ? 7 : 30;
      periodStartStr = addDaysToDate(todayStr, -(totalDays - 1));
      prevEndStr = addDaysToDate(periodStartStr, -1);
      prevStartStr = addDaysToDate(prevEndStr, -(totalDays - 1));

      for (let i = totalDays - 1; i >= 0; i--) {
        const dStr = addDaysToDate(todayStr, -i);
        const [, mm, dd] = dStr.split('-');
        const [y, m, d] = dStr.split('-').map(Number);
        const dateInstance = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
        const weekdayShort = dateInstance
          .toLocaleDateString('pt-BR', { weekday: 'short', timeZone: STUDIO_TIME_ZONE })
          .replace('.', '');
        buckets.push({
          key: dStr,
          label: `${dd}/${mm}`,
          fullLabel: `${weekdayShort.charAt(0).toUpperCase() + weekdayShort.slice(1)}, ${dd}/${mm}/${y}`,
          startDate: dStr,
          endDate: dStr,
        });
      }
    } else if (consolidatedPeriod === '90d') {
      // 13 semanas (~91 dias) agrupadas semanalmente
      const totalWeeks = 13;
      const totalDays = totalWeeks * 7;
      periodStartStr = addDaysToDate(todayStr, -(totalDays - 1));
      prevEndStr = addDaysToDate(periodStartStr, -1);
      prevStartStr = addDaysToDate(prevEndStr, -(totalDays - 1));

      for (let w = 0; w < totalWeeks; w++) {
        const start = addDaysToDate(periodStartStr, w * 7);
        const end = addDaysToDate(start, 6);
        const [, sm, sd] = start.split('-');
        const [, em, ed] = end.split('-');
        buckets.push({
          key: start,
          label: `${sd}/${sm}`,
          fullLabel: `Semana ${sd}/${sm} a ${ed}/${em}`,
          startDate: start,
          endDate: end,
        });
      }
    } else {
      // '6m' ou '12m': agrupamento mensal seguro em UTC meio-dia
      const monthsCount = consolidatedPeriod === '6m' ? 6 : 12;
      const firstMonthDate = new Date(Date.UTC(todayParts[0], todayParts[1] - 1 - (monthsCount - 1), 1, 12, 0, 0));
      const prevFirstMonthDate = new Date(Date.UTC(firstMonthDate.getUTCFullYear(), firstMonthDate.getUTCMonth() - monthsCount, 1, 12, 0, 0));
      const prevLastMonthDate = new Date(Date.UTC(firstMonthDate.getUTCFullYear(), firstMonthDate.getUTCMonth(), 0, 12, 0, 0));

      const toUTCDateStr = (d: Date) =>
        `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

      periodStartStr = toUTCDateStr(firstMonthDate);
      prevStartStr = toUTCDateStr(prevFirstMonthDate);
      prevEndStr = toUTCDateStr(prevLastMonthDate);

      for (let m = 0; m < monthsCount; m++) {
        const mStart = new Date(Date.UTC(firstMonthDate.getUTCFullYear(), firstMonthDate.getUTCMonth() + m, 1, 12, 0, 0));
        const mYear = mStart.getUTCFullYear();
        const mOneBased = mStart.getUTCMonth() + 1;
        const mLastDay = getDaysInMonth(mYear, mOneBased);
        const monthPrefix = `${mYear}-${String(mOneBased).padStart(2, '0')}`;
        const monthAbbr = MONTH_ABBR_PT[mStart.getUTCMonth()];
        const yy = String(mYear).slice(-2);
        buckets.push({
          key: monthPrefix,
          label: `${monthAbbr}/${yy}`,
          fullLabel: `${monthAbbr} de ${mYear}`,
          startDate: `${monthPrefix}-01`,
          endDate: `${monthPrefix}-${String(mLastDay).padStart(2, '0')}`,
        });
      }
    }

    const chartSeries = buckets.map((bucket) => {
      const bucketComandas = closedComandas.filter((c) => {
        const d = getComandaDate(c);
        return d >= bucket.startDate && d <= bucket.endDate;
      });
      const bucketApps = validAppointments.filter((a) => {
        const d = toStudioDateString(a.date);
        return d >= bucket.startDate && d <= bucket.endDate;
      });

      const comandasRevenueCents = bucketComandas.reduce((sum, c) => sum + getComandaAmountCents(c), 0);

      let uncoveredCompletedRevenueCents = 0;
      let scheduledOpenRevenueCents = 0;
      let uncoveredCompletedCount = 0;
      let scheduledOpenCount = 0;

      bucketApps.forEach((app) => {
        if (isAppointmentCoveredByClosedComanda(app, closedComandas)) return;
        const priceCents = Math.max(0, toCents(app.price || 0));
        if (app.paymentStatus === 'pago') {
          uncoveredCompletedRevenueCents += priceCents;
          uncoveredCompletedCount += 1;
        } else {
          scheduledOpenRevenueCents += priceCents;
          scheduledOpenCount += 1;
        }
      });

      const realizadoCents = comandasRevenueCents + uncoveredCompletedRevenueCents;
      const previstoCents = scheduledOpenRevenueCents;
      const consolidadoCents = realizadoCents + previstoCents;
      const realizado = fromCents(realizadoCents);
      const previsto = fromCents(previstoCents);
      const consolidado = fromCents(consolidadoCents);
      const transacoes = bucketComandas.length + uncoveredCompletedCount + scheduledOpenCount;

      return {
        key: bucket.key,
        label: bucket.label,
        fullLabel: bucket.fullLabel,
        realizado,
        previsto,
        consolidado,
        transacoes,
        ticketMedio: transacoes > 0 ? consolidado / transacoes : 0,
      };
    });

    const totalRealizado = fromCents(chartSeries.reduce((sum, item) => sum + toCents(item.realizado), 0));
    const totalPrevisto = fromCents(chartSeries.reduce((sum, item) => sum + toCents(item.previsto), 0));
    const totalConsolidado = fromCents(toCents(totalRealizado) + toCents(totalPrevisto));
    const totalTransacoes = chartSeries.reduce((sum, item) => sum + item.transacoes, 0);
    const ticketMedio = totalTransacoes > 0 ? totalConsolidado / totalTransacoes : 0;
    const realizadoPct = totalConsolidado > 0 ? Math.round((totalRealizado / totalConsolidado) * 100) : 0;

    // Período anterior equivalente para comparativo percentual
    const prevClosedComandas = closedComandas.filter((c) => {
      const d = getComandaDate(c);
      return d >= prevStartStr && d <= prevEndStr;
    });
    const prevApps = validAppointments.filter((a) => {
      const d = toStudioDateString(a.date);
      return d >= prevStartStr && d <= prevEndStr;
    });
    const prevComandasRevCents = prevClosedComandas.reduce((sum, c) => sum + getComandaAmountCents(c), 0);
    const prevAppsRevCents = prevApps.reduce((sum, a) => {
      if (isAppointmentCoveredByClosedComanda(a, closedComandas)) return sum;
      return sum + Math.max(0, toCents(a.price || 0));
    }, 0);
    const prevTotalConsolidado = fromCents(prevComandasRevCents + prevAppsRevCents);
    const deltaPct =
      prevTotalConsolidado > 0
        ? ((totalConsolidado - prevTotalConsolidado) / prevTotalConsolidado) * 100
        : null;

    const peakBucket = [...chartSeries].sort((a, b) => b.consolidado - a.consolidado)[0] || null;

    const formatBRShort = (iso: string) => {
      const [y, m, d] = iso.split('-');
      return `${d}/${m}/${y}`;
    };

    return {
      chartSeries,
      totalRealizado,
      totalPrevisto,
      totalConsolidado,
      totalTransacoes,
      ticketMedio,
      realizadoPct,
      deltaPct,
      peakBucket,
      rangeLabel: `${formatBRShort(periodStartStr)} até ${formatBRShort(todayStr)}`,
      hasData: totalConsolidado > 0,
    };
  }, [consolidatedDataSource, consolidatedPeriod, currentRole, currentProfessional, todayStr]);

  return (
    <div className="space-y-6">
      {/* Welcome Banner with Role & Business Context */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 sm:p-8 relative overflow-hidden shadow-sm">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2">
              <span className="text-xs uppercase tracking-wider font-mono text-amber-400 bg-slate-800/80 px-2.5 py-0.5 rounded-md">
                Painel {currentRole.toUpperCase()} · {currentBusiness?.tradeName || 'Studio'}
              </span>
              <span className="text-xs text-slate-400">
                · Hoje,{' '}
                {new Date().toLocaleDateString('pt-BR', {
                  day: 'numeric',
                  month: 'long',
                  timeZone: STUDIO_TIME_ZONE,
                })}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              {currentRole === 'ceo'
                ? `Visão Estratégica & Desempenho`
                : currentRole === 'gerente'
                ? `Rotina Operacional & Recepção`
                : `Olá, ${currentProfessional?.name || 'Profissional'}`}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {currentRole === 'ceo'
                ? 'Monitore o faturamento consolidado, ocupação de agenda, comissionamento da equipe e expansão da sua rede de studios.'
                : currentRole === 'gerente'
                ? 'Controle o fluxo de clientes na recepção, horários em atendimento e fechamento de comandas do dia.'
                : 'Acompanhe seus horários de atendimento de hoje, clientes confirmados e comissões acumuladas no mês.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={() => setDashboardView(dashboardView === 'relatorios' ? 'operacional' : 'relatorios')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                dashboardView === 'relatorios'
                  ? 'bg-slate-800 text-white hover:bg-slate-700 border border-slate-700'
                  : 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-sm'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>{dashboardView === 'relatorios' ? 'Ver Fila Operacional' : 'Aba de Relatórios & Gráficos'}</span>
            </button>
            <button
              onClick={() => setIsNewAppointmentModalOpen(true)}
              className="px-4 py-2.5 bg-white text-slate-900 hover:bg-slate-100 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center gap-2"
            >
              <Calendar className="w-4 h-4 text-slate-900" />
              <span>Novo Agendamento</span>
            </button>
            <button
              onClick={() => setActiveTab('agenda')}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold border border-slate-700 transition-colors cursor-pointer flex items-center gap-2"
            >
              <span>Ver Agenda Completa</span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </div>
      </div>

      {/* Multi-Units Network Bar (quando o gestor ou CEO gerencia múltiplas unidades) */}
      {managedBusinesses.length > 1 && (
        <div className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-indigo-900/60 shadow-xs">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0 border border-indigo-500/30">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase font-extrabold text-indigo-300 tracking-wider">Rede Multi-Unidades</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-500/30">
                  {managedBusinesses.length} unidades vinculadas
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Você está operando a unidade <strong className="text-white">{currentBusiness?.tradeName}</strong> ({currentBusiness?.isHeadquarters ? 'Matriz' : 'Filial'}). Alterne entre unidades ou acompanhe os KPIs consolidados.
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveTab('unidades')}
            className="px-4 py-2.5 bg-white text-slate-950 hover:bg-slate-100 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 shrink-0 shadow-xs active:scale-98"
          >
            <span>Ver Painel Consolidado de Unidades</span>
            <ChevronRight className="w-4 h-4 text-slate-700" />
          </button>
        </div>
      )}

      {/* Navigation Switcher: Visão Operacional vs Relatórios & Gráficos */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setDashboardView('operacional')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-2 ${
            dashboardView === 'operacional'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Visão Operacional & Fila</span>
        </button>

        <button
          onClick={() => setDashboardView('relatorios')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-2 ${
            dashboardView === 'relatorios'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
              : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
          }`}
        >
          <BarChart3 className="w-4 h-4 text-emerald-500" />
          <span>Relatórios & Gráficos (Recharts)</span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
            Vendas & Ocupação
          </span>
        </button>
      </div>

      {/* View Content: Relatórios vs Operacional */}
      {dashboardView === 'relatorios' ? (
        <ReportsManager />
      ) : (
        <>

      {/* Resumo de Indicadores: Total de Agendamentos, Receita Mensal, Taxa de Ocupação e Novos Clientes */}
      <IndicatorSummary
        appointments={activeAppointments}
        comandas={activeComandas}
        clients={activeClients}
        professionals={activeProfessionals}
        services={activeServices}
        currentRole={currentRole}
        currentProfessional={currentProfessional}
        currentBusiness={currentBusiness}
        onNavigateTab={(tab) => setActiveTab(tab)}
        onOpenNewAppointment={() => setIsNewAppointmentModalOpen(true)}
        onOpenReports={() => setDashboardView('relatorios')}
      />

      {/* Componente de Metas Mensais: Meta de Faturamento & Barra de Progresso Comparativa Realizado vs Esperado */}
      <MonthlyGoalCard onNavigateTab={setActiveTab} />

      {/* Recharts: Faturamento Consolidado por Período (Acompanhamento Financeiro para Gestores) */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        {/* Header & Controls */}
        <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-slate-900 text-white rounded-xl shadow-2xs shrink-0">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                  Faturamento Consolidado por Período
                </h3>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-md border border-emerald-200/70">
                  Recharts
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {consolidatedDataSource.isNetwork
                  ? `Consolidado da Rede (${managedBusinesses.length} unidades) · `
                  : `${currentBusiness?.tradeName || 'Studio'} · `}
                <span className="font-mono">{consolidatedPeriodAnalysis.rangeLabel}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Unit vs Network Consolidated Toggle */}
            {managedBusinesses.length > 1 && currentRole !== 'profissional' && (
              <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => setConsolidatedScope('unidade')}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                    consolidatedScope === 'unidade'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Unidade Atual
                </button>
                <button
                  type="button"
                  onClick={() => setConsolidatedScope('rede')}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                    consolidatedScope === 'rede'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Rede ({managedBusinesses.length})</span>
                </button>
              </div>
            )}

            {/* Period Selector */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
              {(
                [
                  { id: '7d', label: '7D' },
                  { id: '30d', label: '30D' },
                  { id: '90d', label: '90D' },
                  { id: '6m', label: '6M' },
                  { id: '12m', label: '12M' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setConsolidatedPeriod(p.id)}
                  className={`px-2.5 py-1.5 rounded-lg font-mono font-bold transition-all cursor-pointer ${
                    consolidatedPeriod === p.id
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Chart Type Switcher */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setConsolidatedChartMode('area')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  consolidatedChartMode === 'area'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <AreaChartIcon className="w-3.5 h-3.5 text-emerald-600" />
                <span>Tendência</span>
              </button>
              <button
                type="button"
                onClick={() => setConsolidatedChartMode('barras')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  consolidatedChartMode === 'barras'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5 text-indigo-600" />
                <span>Barras</span>
              </button>
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-5 sm:p-6 bg-slate-50/50 border-b border-slate-100">
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-slate-600 text-[11px] uppercase tracking-wider">
                Total Consolidado
              </span>
              <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <p className="text-xl font-extrabold text-slate-900 font-mono tabular-nums">
              R$ {formatBRL(consolidatedPeriodAnalysis.totalConsolidado)}
            </p>
            <div className="mt-1 flex items-center gap-1.5 text-[10px]">
              {consolidatedPeriodAnalysis.deltaPct !== null ? (
                <span
                  className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                    consolidatedPeriodAnalysis.deltaPct >= 0
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {consolidatedPeriodAnalysis.deltaPct >= 0 ? '+' : ''}
                  {consolidatedPeriodAnalysis.deltaPct.toFixed(1)}% vs anterior
                </span>
              ) : (
                <span className="text-slate-400">Realizado + previsto no período</span>
              )}
            </div>
          </div>

          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-emerald-700 text-[11px] uppercase tracking-wider">
                Realizado (Caixa)
              </span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <p className="text-xl font-extrabold text-emerald-600 font-mono tabular-nums">
              R$ {formatBRL(consolidatedPeriodAnalysis.totalRealizado)}
            </p>
            <span className="text-[10px] text-slate-400 block mt-1">
              {consolidatedPeriodAnalysis.realizadoPct}% do total consolidado
            </span>
          </div>

          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-indigo-700 text-[11px] uppercase tracking-wider">
                Previsto (Agenda)
              </span>
              <CalendarDays className="w-3.5 h-3.5 text-indigo-500" />
            </div>
            <p className="text-xl font-extrabold text-indigo-600 font-mono tabular-nums">
              R$ {formatBRL(consolidatedPeriodAnalysis.totalPrevisto)}
            </p>
            <span className="text-[10px] text-slate-400 block mt-1">
              Atendimentos agendados em aberto
            </span>
          </div>

          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-amber-700 text-[11px] uppercase tracking-wider">
                Ticket Médio &amp; Pico
              </span>
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            </div>
            <p className="text-xl font-extrabold text-slate-900 font-mono tabular-nums">
              R$ {formatBRL(consolidatedPeriodAnalysis.ticketMedio)}
            </p>
            <span className="text-[10px] text-slate-400 block mt-1 truncate">
              {consolidatedPeriodAnalysis.peakBucket && consolidatedPeriodAnalysis.peakBucket.consolidado > 0
                ? `Pico: ${consolidatedPeriodAnalysis.peakBucket.label} (R$ ${formatBRL(consolidatedPeriodAnalysis.peakBucket.consolidado)})`
                : `${consolidatedPeriodAnalysis.totalTransacoes} registros no período`}
            </span>
          </div>
        </div>

        {/* Recharts Canvas */}
        <div className="p-4 sm:p-6">
          <div className="w-full h-72 sm:h-80">
            <ResponsiveContainer width="100%" height="100%">
              {consolidatedChartMode === 'area' ? (
                <ComposedChart
                  data={consolidatedPeriodAnalysis.chartSeries}
                  margin={{ top: 16, right: 16, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="consolidatedRevenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="realizedRevenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0f172a" stopOpacity={0.12} />
                      <stop offset="95%" stopColor="#0f172a" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="label"
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                    minTickGap={18}
                    tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'monospace' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#475569', fontSize: 11, fontFamily: 'monospace' }}
                    tickFormatter={(val) =>
                      val >= 1000 ? `R$${(val / 1000).toFixed(1)}k` : `R$${val}`
                    }
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const item = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white p-3.5 rounded-xl shadow-xl border border-slate-800 text-xs min-w-[230px]">
                          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                            <span className="font-bold text-slate-100">{item.fullLabel}</span>
                            <span className="text-[10px] font-mono text-slate-400">
                              {item.transacoes} mov.
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-emerald-300 font-bold">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                                Consolidado:
                              </span>
                              <span className="font-mono text-emerald-400">
                                R$ {formatBRL(item.consolidado)}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-slate-200">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-sm bg-slate-400" />
                                Realizado (Caixa):
                              </span>
                              <span className="font-mono font-semibold">
                                R$ {formatBRL(item.realizado)}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-indigo-300">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-400" />
                                Previsto (Agenda):
                              </span>
                              <span className="font-mono font-semibold">
                                R$ {formatBRL(item.previsto)}
                              </span>
                            </div>
                            {item.transacoes > 0 && (
                              <div className="flex justify-between items-center text-amber-300 text-[11px] pt-1.5 border-t border-slate-800">
                                <span>Ticket Médio:</span>
                                <span className="font-mono font-semibold">
                                  R$ {formatBRL(item.ticketMedio)}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend
                    verticalAlign="top"
                    align="right"
                    iconType="circle"
                    iconSize={8}
                    wrapperStyle={{ paddingBottom: 12, fontSize: 11 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="consolidado"
                    name="Faturamento Consolidado (R$)"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fill="url(#consolidatedRevenueFill)"
                    dot={{ r: 3, fill: '#10b981', stroke: '#ffffff', strokeWidth: 1.5 }}
                    activeDot={{ r: 6, fill: '#059669', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="realizado"
                    name="Realizado em Caixa (R$)"
                    stroke="#0f172a"
                    strokeWidth={2}
                    fill="url(#realizedRevenueFill)"
                    dot={false}
                    activeDot={{ r: 5, fill: '#0f172a', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="previsto"
                    name="Previsto na Agenda (R$)"
                    stroke="#6366f1"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={false}
                    activeDot={{ r: 5, fill: '#4f46e5', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </ComposedChart>
              ) : (
                <BarChart
                  data={consolidatedPeriodAnalysis.chartSeries}
                  margin={{ top: 16, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="label"
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                    minTickGap={18}
                    tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'monospace' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#475569', fontSize: 11, fontFamily: 'monospace' }}
                    tickFormatter={(val) =>
                      val >= 1000 ? `R$${(val / 1000).toFixed(1)}k` : `R$${val}`
                    }
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const item = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white p-3.5 rounded-xl shadow-xl border border-slate-800 text-xs min-w-[230px]">
                          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                            <span className="font-bold text-slate-100">{item.fullLabel}</span>
                            <span className="text-[10px] font-mono text-slate-400">
                              {item.transacoes} mov.
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-emerald-300 font-bold">
                              <span>Consolidado:</span>
                              <span className="font-mono text-emerald-400">
                                R$ {formatBRL(item.consolidado)}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-slate-200">
                              <span>Realizado (Caixa):</span>
                              <span className="font-mono font-semibold">
                                R$ {formatBRL(item.realizado)}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-indigo-300">
                              <span>Previsto (Agenda):</span>
                              <span className="font-mono font-semibold">
                                R$ {formatBRL(item.previsto)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend
                    verticalAlign="top"
                    align="right"
                    iconType="circle"
                    iconSize={8}
                    wrapperStyle={{ paddingBottom: 12, fontSize: 11 }}
                  />
                  <Bar
                    dataKey="realizado"
                    name="Realizado em Caixa (R$)"
                    stackId="revenue"
                    fill="#10b981"
                    maxBarSize={38}
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="previsto"
                    name="Previsto na Agenda (R$)"
                    stackId="revenue"
                    fill="#6366f1"
                    maxBarSize={38}
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>

          {!consolidatedPeriodAnalysis.hasData && (
            <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  Ainda não há comandas fechadas ou agendamentos neste intervalo ({consolidatedPeriodAnalysis.rangeLabel}).
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('comandas')}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0 self-start sm:self-auto"
              >
                Abrir Comandas / Caixa
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Consolidado: comandas fechadas + agendamentos sem duplicidade · {consolidatedPeriodAnalysis.totalTransacoes} movimentações
          </span>
          <button
            type="button"
            onClick={() => setDashboardView('relatorios')}
            className="text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1 cursor-pointer"
          >
            <span>Explorar Relatórios Detalhados</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Dashboard Financeiro: Gráfico de Linha do Faturamento Semanal + Gráfico de Rosca de Distribuição de Pagamentos */}
      <FinancialDashboard
        comandas={activeComandas}
        appointments={activeAppointments}
        services={activeServices}
        professionals={activeProfessionals}
        currentRole={currentRole}
        currentProfessional={currentProfessional}
        tradeName={currentBusiness?.tradeName}
      />

      {/* Recharts Performance Chart: Volume de Atendimentos & Faturamento Semanal */}
      <WeeklyPerformanceChart
        appointments={activeAppointments}
        comandas={activeComandas}
        services={activeServices}
        professionals={activeProfessionals}
        currentRole={currentRole}
        currentProfessional={currentProfessional}
        tradeName={currentBusiness?.tradeName}
        onNewAppointment={() => setIsNewAppointmentModalOpen(true)}
        onNewComanda={() => setActiveTab('comandas')}
      />

      {/* Ranking Mensal: Top 5 Profissionais por Volume de Atendimentos & Top 5 Serviços Mais Procurados */}
      <TopPerformersRanking
        appointments={activeAppointments}
        professionals={activeProfessionals}
        services={activeServices}
        comandas={activeComandas}
        onNavigateTab={setActiveTab}
        onOpenNewAppointment={() => setIsNewAppointmentModalOpen(true)}
      />

      {/* Main 2-Column Split: Active Operations & Service Highlights */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (2 Cols): Live Queue / Today's Schedule */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  Fluxo de Atendimento de Hoje
                </h3>
              </div>
              <button
                onClick={() => setActiveTab('agenda')}
                className="text-xs text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
              >
                Abrir Grade Completa →
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {todayAppointments.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Nenhum atendimento na fila para hoje.
                </div>
              ) : (
                todayAppointments.map((app) => {
                  const pro = activeProfessionals.find((p) => p.id === app.professionalId);

                  return (
                    <div
                      key={app.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-14 text-center shrink-0">
                          <span className="text-xs font-bold font-mono tabular-nums text-slate-900">
                            {app.startTime}
                          </span>
                          <span className="block text-[10px] text-slate-400 font-mono">
                            {app.endTime}
                          </span>
                        </div>

                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-slate-900">
                              {app.clientName}
                            </span>
                            {(app.groupTotalServices ?? 1) > 1 && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded border border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold">
                                Etapa {app.groupServiceIndex || 1}/{app.groupTotalServices}
                              </span>
                            )}
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${
                                app.status === 'em_atendimento'
                                  ? 'bg-amber-100 text-amber-800 border-amber-300 animate-pulse'
                                  : app.status === 'concluido'
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {app.status.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {app.serviceName} · com {pro?.name || 'Profissional'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <span className="font-mono tabular-nums text-xs font-bold text-slate-900">
                          R$ {app.price.toFixed(2)}
                        </span>

                        {app.status === 'agendado' && (
                          <button
                            onClick={() => updateAppointmentStatus(app.id, 'confirmado')}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-md transition-colors cursor-pointer"
                          >
                            Confirmar
                          </button>
                        )}
                        {app.status === 'confirmado' && (
                          <button
                            onClick={() => updateAppointmentStatus(app.id, 'em_atendimento')}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-md transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <PlayCircle className="w-3 h-3" />
                            <span>Iniciar</span>
                          </button>
                        )}
                        {app.status === 'em_atendimento' && (
                          <button
                            onClick={() => {
                              updateAppointmentStatus(app.id, 'concluido');
                              setActiveTab('comandas');
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Fechar Caixa</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Quick SaaS Multi-Tenant Registration Card */}
          <div className="bg-linear-to-r from-slate-900 to-slate-800 text-white p-5 rounded-xl border border-slate-800 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-semibold text-amber-400">Expansão de Negócio SaaS</span>
              <h4 className="text-sm font-bold text-white mt-0.5">
                Deseja gerenciar outra barbearia, clínica ou salão de beleza?
              </h4>
              <p className="text-xs text-slate-300 mt-1 max-w-md">
                Cadastre novas unidades no mesmo painel com isolamento de dados, profissionais e tabelas de comissão.
              </p>
            </div>
            <button
              onClick={() => setIsNewStudioModalOpen(true)}
              className="px-4 py-2 bg-white text-slate-900 hover:bg-slate-100 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0"
            >
              + Cadastrar Studio
            </button>
          </div>
        </div>

        {/* Right Column: Top Services & Quick Stats */}
        <div className="space-y-4">
          {/* Top Services */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Procedimentos Mais Realizados
              </h3>
              <Scissors className="w-4 h-4 text-slate-400" />
            </div>

            <div className="space-y-3">
              {activeServices.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center">Nenhum serviço cadastrado.</p>
              ) : (
                activeServices.slice(0, 4).map((srv) => (
                  <div key={srv.id} className="text-xs">
                    <div className="flex justify-between items-center mb-1">
                      <span className="font-semibold text-slate-800 truncate max-w-[180px]">
                        {srv.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 font-bold">
                        R$ {srv.price.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{srv.category} · {srv.durationMinutes} min</span>
                      <span className="text-emerald-600 font-medium font-mono tabular-nums">
                        Comissão {srv.commissionPercentage}%
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <button
              onClick={() => setActiveTab('servicos')}
              className="mt-4 w-full py-1.5 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer text-center block"
            >
              Ver Tabela de Serviços Completa
            </button>
          </div>

          {/* Quick Team Roster Preview */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Especialistas em Atividade
              </h3>
              <Users className="w-4 h-4 text-slate-400" />
            </div>

            <div className="space-y-2.5">
              {activeProfessionals.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center">Nenhum profissional cadastrado.</p>
              ) : (
                activeProfessionals.map((pro) => (
                  <div key={pro.id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={pro.avatar}
                        alt={pro.name}
                        className="w-7 h-7 rounded-full object-cover border border-slate-200"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800 truncate">{pro.name}</p>
                        <p className="text-[10px] text-slate-400 truncate capitalize">
                          {pro.role}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] text-emerald-700 font-mono tabular-nums font-semibold shrink-0">
                      R$ {(pro.totalEarningsMonth || 0).toLocaleString('pt-BR')}
                    </span>
                  </div>
                ))
              )}
            </div>

            <button
              onClick={() => setActiveTab('profissionais')}
              className="mt-4 w-full py-1.5 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer text-center block"
            >
              Gerenciar Equipe
            </button>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
