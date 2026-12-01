import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  DollarSign,
  CreditCard,
  Banknote,
  QrCode,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Receipt,
  PieChart as PieChartIcon,
  Percent,
  CheckCircle2,
  Sparkles,
  Layers,
  Users,
  Target,
  CalendarDays,
  Activity,
  ArrowDownRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { Comanda, Appointment, UserRole, Professional, Service } from '../../types';
import {
  addDaysToDate,
  getDaysInMonth,
  getStudioDateParts,
  getStudioMonthParts,
  getTodayDateString,
  getWeekdayFromDateString,
  toStudioDateString,
} from '../../utils/date';
import {
  comandaInvolvesProfessional,
  getComandaRevenueForProfessional,
  isAppointmentCoveredByClosedComanda,
} from '../../utils/commissions';
import { getComandaCashDate, getPaymentBreakdownFromComanda } from '../../utils/financialMetrics';
import { fromCents, toCents } from '../../utils/money';

interface FinancialDashboardProps {
  comandas?: Comanda[];
  appointments?: Appointment[];
  services?: Service[];
  professionals?: Professional[];
  currentRole?: UserRole;
  currentProfessional?: Professional | null;
  tradeName?: string;
}

interface PaymentSlice {
  name: string;
  key: 'pix' | 'cartao' | 'dinheiro' | 'outros';
  value: number;
  count: number;
  percentage: number;
  color: string;
  icon: React.ElementType;
}

export const FinancialDashboard: React.FC<FinancialDashboardProps> = ({
  comandas = [],
  appointments = [],
  services = [],
  professionals = [],
  currentRole = 'gerente',
  currentProfessional = null,
  tradeName = 'Estabelecimento',
}) => {
  const [weekOffset, setWeekOffset] = useState<number>(0); // 0 = semana atual, -1 = semana passada
  const [activeDonutIndex, setActiveDonutIndex] = useState<number | null>(null);

  const todayStr = getTodayDateString();

  // Mês e ano de referência em America/Sao_Paulo
  const studioParts = useMemo(() => getStudioDateParts(), []);
  const monthParts = useMemo(() => getStudioMonthParts(), []);
  const currentYear = monthParts.year;
  const currentMonthNum = monthParts.month;
  const currentYearMonth = monthParts.prefix;
  const prevYearMonth = useMemo(() => {
    const prevDate = new Date(Date.UTC(monthParts.year, monthParts.monthIndex - 1, 15));
    return `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;
  }, [monthParts]);
  const monthNames = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  const currentMonthName = monthNames[monthParts.monthIndex];
  const currentDayOfMonth = Number(studioParts.day);
  const daysInCurrentMonth = getDaysInMonth(currentYear, currentMonthNum);

  // Data base com navegação semanal em America/Sao_Paulo
  const anchorDateStr = useMemo(
    () => addDaysToDate(todayStr, weekOffset * 7),
    [todayStr, weekOffset]
  );

  // Calcula os 7 dias da semana (Segunda a Domingo)
  const weekDays = useMemo(() => {
    const currentDay = getWeekdayFromDateString(anchorDateStr);
    const distanceToMonday = currentDay === 0 ? -6 : 1 - currentDay;
    const mondayStr = addDaysToDate(anchorDateStr, distanceToMonday);

    const days = [];
    const dayNames = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
    const fullDayNames = [
      'Segunda-feira',
      'Terça-feira',
      'Quarta-feira',
      'Quinta-feira',
      'Sexta-feira',
      'Sábado',
      'Domingo',
    ];

    for (let i = 0; i < 7; i++) {
      const dateStr = addDaysToDate(mondayStr, i);
      const [, monthStr, dayStr] = dateStr.split('-');

      days.push({
        name: dayNames[i],
        fullName: fullDayNames[i],
        dateStr,
        dayNumber: Number(dayStr),
        monthNumber: Number(monthStr),
        isToday: dateStr === todayStr,
      });
    }
    return days;
  }, [anchorDateStr, todayStr]);

  // Filtragem por profissional quando a role for 'profissional' (inclui comandas unificadas)
  const scopedComandas = useMemo(() => {
    if (currentRole === 'profissional' && currentProfessional) {
      return comandas.filter((c) => comandaInvolvesProfessional(c, currentProfessional.id));
    }
    return comandas;
  }, [comandas, currentRole, currentProfessional]);

  const scopedAppointments = useMemo(() => {
    if (currentRole === 'profissional' && currentProfessional) {
      return appointments.filter((a) => a.professionalId === currentProfessional.id);
    }
    return appointments;
  }, [appointments, currentRole, currentProfessional]);

  const getScopedComandaValue = React.useCallback(
    (cmd: Comanda) => {
      if (currentRole === 'profissional' && currentProfessional) {
        return getComandaRevenueForProfessional(
          cmd,
          currentProfessional.id,
          services,
          professionals
        ).revenue;
      }
      return cmd.total || 0;
    },
    [currentRole, currentProfessional, services, professionals]
  );

  // --------------------------------------------------------------------------
  // KPIs MENSAIS E CONSOLIDADOS (Regime de Caixa em America/Sao_Paulo)
  // --------------------------------------------------------------------------
  const monthlyMetrics = useMemo(() => {
    const allClosedComandas = scopedComandas.filter((c) => c.status === 'fechada');

    // 1. Comandas fechadas no mês corrente e no mês anterior
    const monthComandas = allClosedComandas.filter((c) =>
      getComandaCashDate(c).startsWith(currentYearMonth)
    );
    const prevMonthComandas = allClosedComandas.filter((c) =>
      getComandaCashDate(c).startsWith(prevYearMonth)
    );

    // 2. Agendamentos no mês corrente (não cancelados)
    const monthApps = scopedAppointments.filter(
      (a) => toStudioDateString(a.date).startsWith(currentYearMonth) && a.status !== 'cancelado'
    );
    const prevMonthPaidApps = scopedAppointments.filter(
      (a) =>
        toStudioDateString(a.date).startsWith(prevYearMonth) &&
        a.status !== 'cancelado' &&
        a.paymentStatus === 'pago' &&
        !isAppointmentCoveredByClosedComanda(a, allClosedComandas)
    );

    const uncoveredPaidApps = monthApps.filter(
      (a) => a.paymentStatus === 'pago' && !isAppointmentCoveredByClosedComanda(a, allClosedComandas)
    );

    const revenueFromComandasCents = monthComandas.reduce(
      (acc, c) => acc + Math.max(0, toCents(getScopedComandaValue(c))),
      0
    );
    const uncoveredPaidCents = uncoveredPaidApps.reduce(
      (acc, a) => acc + Math.max(0, toCents(a.price || 0)),
      0
    );

    const faturamentoMensal = fromCents(revenueFromComandasCents + uncoveredPaidCents);

    const prevMonthRevenueCents =
      prevMonthComandas.reduce((acc, c) => acc + Math.max(0, toCents(getScopedComandaValue(c))), 0) +
      prevMonthPaidApps.reduce((acc, a) => acc + Math.max(0, toCents(a.price || 0)), 0);
    const prevMonthRevenue = fromCents(prevMonthRevenueCents);
    const deltaPct =
      prevMonthRevenue > 0
        ? ((faturamentoMensal - prevMonthRevenue) / prevMonthRevenue) * 100
        : null;

    const paidTransactions = monthComandas.length + uncoveredPaidApps.length;
    const numeroAtendimentos = monthApps.length > 0 ? monthApps.length : monthComandas.length;

    const concluidos = monthApps.filter((a) => a.status === 'concluido').length;
    const taxaConclusao = numeroAtendimentos > 0
      ? Math.round((concluidos / numeroAtendimentos) * 100)
      : 0;

    // Ticket Médio sobre recebimentos realizados
    const ticketMedio = paidTransactions > 0 ? faturamentoMensal / paidTransactions : 0;

    // Projeção do Mês (Ritmo diário projetado para 30/31 dias)
    const dailyPace = currentDayOfMonth > 0 ? faturamentoMensal / currentDayOfMonth : 0;
    const projecaoMensal = Math.round(dailyPace * daysInCurrentMonth);

    return {
      faturamentoMensal,
      deltaPct,
      paidTransactions,
      numeroAtendimentos,
      ticketMedio,
      taxaConclusao,
      projecaoMensal,
      currentMonthName,
      currentYear,
    };
  }, [
    scopedComandas,
    scopedAppointments,
    currentYearMonth,
    prevYearMonth,
    currentMonthName,
    currentYear,
    currentDayOfMonth,
    daysInCurrentMonth,
    getScopedComandaValue,
  ]);

  // 1. Dados do Gráfico de Linha (Faturamento Semanal em Regime de Caixa)
  const weeklyLineData = useMemo(() => {
    const allClosedComandas = scopedComandas.filter((c) => c.status === 'fechada');

    return weekDays.map((day) => {
      const dayComandas = allClosedComandas.filter((c) => getComandaCashDate(c) === day.dateStr);
      const revenueFromComandasCents = dayComandas.reduce(
        (acc, c) => acc + Math.max(0, toCents(getScopedComandaValue(c))),
        0
      );

      const dayApps = scopedAppointments.filter(
        (a) => toStudioDateString(a.date) === day.dateStr && a.status !== 'cancelado'
      );
      const uncoveredPaidApps = dayApps.filter(
        (a) => a.paymentStatus === 'pago' && !isAppointmentCoveredByClosedComanda(a, allClosedComandas)
      );
      const uncoveredPaidCents = uncoveredPaidApps.reduce(
        (acc, a) => acc + Math.max(0, toCents(a.price || 0)),
        0
      );

      const faturamento = fromCents(revenueFromComandasCents + uncoveredPaidCents);
      const transacoes = dayComandas.length + uncoveredPaidApps.length;

      return {
        name: day.name,
        fullName: day.fullName,
        dateStr: day.dateStr,
        displayLabel: `${day.name} (${day.dayNumber}/${day.monthNumber})`,
        isToday: day.isToday,
        faturamento,
        transacoes,
        ticketMedio: transacoes > 0 ? faturamento / transacoes : 0,
      };
    });
  }, [weekDays, scopedComandas, scopedAppointments, getScopedComandaValue]);

  // 2. Dados do Gráfico de Rosca (Distribuição de Pagamentos: PIX, Cartão, Dinheiro)
  const paymentDistributionData = useMemo<PaymentSlice[]>(() => {
    const startDate = weekDays[0]?.dateStr || '';
    const endDate = weekDays[6]?.dateStr || '';
    const isProScoped = currentRole === 'profissional' && Boolean(currentProfessional);

    const periodComandas = scopedComandas.filter((c) => {
      if (c.status !== 'fechada') return false;
      const cashDate = getComandaCashDate(c);
      return cashDate >= startDate && cashDate <= endDate;
    });

    let pixCents = 0;
    let pixCount = 0;
    let cardCents = 0;
    let cardCount = 0;
    let cashCents = 0;
    let cashCount = 0;

    periodComandas.forEach((cmd) => {
      const scopedCents = isProScoped ? toCents(getScopedComandaValue(cmd)) : undefined;
      const parts = getPaymentBreakdownFromComanda(cmd, scopedCents);

      if (parts.pix > 0) {
        pixCents += parts.pix;
        pixCount += 1;
      }
      const cmdCardCents = parts.cartao_credito + parts.cartao_debito;
      if (cmdCardCents > 0) {
        cardCents += cmdCardCents;
        cardCount += 1;
      }
      if (parts.dinheiro > 0) {
        cashCents += parts.dinheiro;
        cashCount += 1;
      }
    });

    const totalCents = pixCents + cardCents + cashCents;

    if (totalCents === 0) {
      return [
        {
          name: 'PIX',
          key: 'pix',
          value: 0,
          count: 0,
          percentage: 0,
          color: '#10b981',
          icon: QrCode,
        },
        {
          name: 'Cartão (Crédito/Débito)',
          key: 'cartao',
          value: 0,
          count: 0,
          percentage: 0,
          color: '#6366f1',
          icon: CreditCard,
        },
        {
          name: 'Dinheiro',
          key: 'dinheiro',
          value: 0,
          count: 0,
          percentage: 0,
          color: '#f59e0b',
          icon: Banknote,
        },
      ];
    }

    return [
      {
        name: 'PIX',
        key: 'pix',
        value: fromCents(pixCents),
        count: pixCount,
        percentage: Math.round((pixCents / totalCents) * 100),
        color: '#10b981',
        icon: QrCode,
      },
      {
        name: 'Cartão (Crédito/Débito)',
        key: 'cartao',
        value: fromCents(cardCents),
        count: cardCount,
        percentage: Math.round((cardCents / totalCents) * 100),
        color: '#6366f1',
        icon: CreditCard,
      },
      {
        name: 'Dinheiro',
        key: 'dinheiro',
        value: fromCents(cashCents),
        count: cashCount,
        percentage: Math.round((cashCents / totalCents) * 100),
        color: '#f59e0b',
        icon: Banknote,
      },
    ];
  }, [weekDays, scopedComandas, currentRole, currentProfessional, getScopedComandaValue]);

  // Resumo de KPIs Semanais
  const totalWeeklyRevenue = useMemo(() => {
    return weeklyLineData.reduce((acc, d) => acc + d.faturamento, 0);
  }, [weeklyLineData]);

  const totalWeeklyTransactions = useMemo(() => {
    return weeklyLineData.reduce((acc, d) => acc + d.transacoes, 0);
  }, [weeklyLineData]);

  const topPaymentMethod = useMemo(() => {
    return [...paymentDistributionData].sort((a, b) => b.value - a.value)[0];
  }, [paymentDistributionData]);

  const weekRangeLabel = useMemo(() => {
    if (weekDays.length === 0) return '';
    const start = weekDays[0];
    const end = weekDays[6];
    return `${start.dayNumber}/${start.monthNumber} a ${end.dayNumber}/${end.monthNumber}`;
  }, [weekDays]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden space-y-6">
      {/* ------------------------------------------------------------- */}
      {/* 1. HEADER DO DASHBOARD FINANCEIRO                              */}
      {/* ------------------------------------------------------------- */}
      <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/60">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-600 text-white rounded-xl shadow-xs shrink-0">
            <DollarSign className="w-5 h-5 text-emerald-100" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                Dashboard Financeiro
              </h2>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-md border border-emerald-200">
                Indicadores Chave (KPIs)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Faturamento mensal, ticket médio, volume de atendimentos e conciliação de métodos de pagamento · {tradeName}
            </p>
          </div>
        </div>

        {/* Navegador Semanal para Gráficos */}
        <div className="flex items-center bg-white rounded-xl border border-slate-200 p-1 text-xs shadow-2xs self-start md:self-auto">
          <button
            onClick={() => setWeekOffset((prev) => prev - 1)}
            className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
            title="Semana anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-3 font-mono font-bold text-slate-800 select-none">
            {weekRangeLabel}
          </span>
          <button
            onClick={() => setWeekOffset((prev) => prev + 1)}
            className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
            title="Próxima semana"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {weekOffset !== 0 && (
            <button
              onClick={() => setWeekOffset(0)}
              className="text-[11px] font-bold text-emerald-600 px-2.5 py-0.5 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
            >
              Hoje
            </button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 2. CARDS DE INDICADORES CHAVE (KPIs) NO TOPO DO DASHBOARD     */}
      {/* (Faturamento Mensal, Ticket Médio, Número de Atendimentos)     */}
      {/* ------------------------------------------------------------- */}
      <div className="px-5 sm:px-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* CARD 1: FATURAMENTO MENSAL */}
          <div className="p-4 sm:p-5 bg-gradient-to-br from-emerald-50/70 via-white to-white rounded-2xl border border-emerald-200/80 shadow-2xs hover:shadow-xs transition-shadow relative overflow-hidden group">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                <span>Faturamento Mensal</span>
              </span>
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <DollarSign className="w-4 h-4" />
              </div>
            </div>

            <div className="flex items-baseline gap-1 my-1">
              <span className="text-xl sm:text-2xl font-black text-slate-900 font-mono tabular-nums tracking-tight">
                R$ {monthlyMetrics.faturamentoMensal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="pt-2 border-t border-emerald-100/70 flex items-center justify-between text-[11px]">
              {monthlyMetrics.deltaPct !== null ? (
                <span
                  className={`inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-md ${
                    monthlyMetrics.deltaPct >= 0
                      ? 'text-emerald-700 bg-emerald-100/80'
                      : 'text-rose-700 bg-rose-100/80'
                  }`}
                >
                  {monthlyMetrics.deltaPct >= 0 ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {monthlyMetrics.deltaPct >= 0 ? '+' : ''}
                    {monthlyMetrics.deltaPct.toFixed(1)}%
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-md">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{monthlyMetrics.paidTransactions} receb.</span>
                </span>
              )}
              <span className="text-slate-500 text-[11px] truncate">
                {monthlyMetrics.currentMonthName} {monthlyMetrics.currentYear}
              </span>
            </div>
            <div className="mt-1 text-[10px] text-slate-400 truncate">
              Projeção: R$ {monthlyMetrics.projecaoMensal.toLocaleString('pt-BR', { minimumFractionDigits: 0 })} no fechamento
            </div>
          </div>

          {/* CARD 2: TICKET MÉDIO */}
          <div className="p-4 sm:p-5 bg-gradient-to-br from-indigo-50/70 via-white to-white rounded-2xl border border-indigo-200/80 shadow-2xs hover:shadow-xs transition-shadow relative overflow-hidden group">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                <span>Ticket Médio</span>
              </span>
              <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 border border-indigo-500/20 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
            </div>

            <div className="flex items-baseline gap-1 my-1">
              <span className="text-xl sm:text-2xl font-black text-indigo-700 font-mono tabular-nums tracking-tight">
                R$ {monthlyMetrics.ticketMedio.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="pt-2 border-t border-indigo-100/70 flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 font-bold text-indigo-700 bg-indigo-100/80 px-2 py-0.5 rounded-md">
                <Sparkles className="w-3 h-3 text-indigo-600" />
                <span>Por Cliente</span>
              </span>
              <span className="text-slate-500 text-[11px]">
                Base comanda
              </span>
            </div>
            <div className="mt-1 text-[10px] text-slate-400 truncate">
              Média ponderada por cliente atendido
            </div>
          </div>

          {/* CARD 3: NÚMERO DE ATENDIMENTOS */}
          <div className="p-4 sm:p-5 bg-gradient-to-br from-blue-50/70 via-white to-white rounded-2xl border border-blue-200/80 shadow-2xs hover:shadow-xs transition-shadow relative overflow-hidden group">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                <span>Número de Atendimentos</span>
              </span>
              <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 border border-blue-500/20 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
            </div>

            <div className="flex items-baseline gap-1 my-1">
              <span className="text-xl sm:text-2xl font-black text-slate-900 font-mono tabular-nums tracking-tight">
                {monthlyMetrics.numeroAtendimentos}
              </span>
              <span className="text-xs text-slate-500 font-medium ml-1">no mês</span>
            </div>

            <div className="pt-2 border-t border-blue-100/70 flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 font-bold text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-md">
                <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                <span>{monthlyMetrics.taxaConclusao}% concluídos</span>
              </span>
              <span className="text-slate-500 text-[11px]">
                {monthlyMetrics.currentMonthName}
              </span>
            </div>
            <div className="mt-1 text-[10px] text-slate-400 truncate">
              {(monthlyMetrics.numeroAtendimentos / (currentDayOfMonth || 1)).toFixed(1)} atendimentos/dia no salão
            </div>
          </div>

          {/* CARD 4: FATURAMENTO SEMANAL & MÉTODO PREFERIDO */}
          <div className="p-4 sm:p-5 bg-gradient-to-br from-amber-50/70 via-white to-white rounded-2xl border border-amber-200/80 shadow-2xs hover:shadow-xs transition-shadow relative overflow-hidden group">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                <span>Faturamento Semanal</span>
              </span>
              <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 border border-amber-500/20 flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>

            <div className="flex items-baseline gap-1 my-1">
              <span className="text-xl sm:text-2xl font-black text-slate-900 font-mono tabular-nums tracking-tight">
                R$ {totalWeeklyRevenue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="pt-2 border-t border-amber-100/70 flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 font-bold text-emerald-800 bg-emerald-100/80 px-2 py-0.5 rounded-md">
                <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                <span>Líder: {topPaymentMethod?.name?.split(' ')[0] || 'PIX'} ({topPaymentMethod?.percentage || 0}%)</span>
              </span>
              <span className="text-slate-500 text-[11px] font-mono">
                {totalWeeklyTransactions} atend.
              </span>
            </div>
            <div className="mt-1 text-[10px] text-slate-400 truncate">
              {weekOffset === 0 ? 'Semana atual em andamento' : 'Semana selecionada nos gráficos'}
            </div>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 3. GRÁFICOS RECHARTS: LINHA SEMANAL + ROSCA DE PAGAMENTOS     */}
      {/* ------------------------------------------------------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 px-5 sm:px-6 pb-6">
        {/* GRÁFICO 1: Faturamento Semanal (Line Chart) - 7 colunas */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between shadow-2xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <span>Evolução do Faturamento Semanal</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Curva diária de receita em Reais (R$) gerada de Segunda a Domingo
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
              R$ {totalWeeklyRevenue.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}
            </span>
          </div>

          <div className="w-full h-64 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeklyLineData} margin={{ top: 15, right: 20, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="name"
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                  tick={({ x, y, payload }) => {
                    const item = weeklyLineData.find((d) => d.name === payload.value);
                    const isToday = item?.isToday;
                    return (
                      <g transform={`translate(${x},${y})`}>
                        <text
                          x={0}
                          y={0}
                          dy={16}
                          textAnchor="middle"
                          fill={isToday ? '#2563eb' : '#64748b'}
                          fontSize={11}
                          fontWeight={isToday ? 700 : 500}
                        >
                          {payload.value}
                        </text>
                        {isToday && <circle cx={0} cy={22} r={2.5} fill="#2563eb" />}
                      </g>
                    );
                  }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#059669', fontSize: 11, fontFamily: 'monospace' }}
                  tickFormatter={(val) => `R$${val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}`}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white p-3.5 rounded-xl shadow-xl border border-slate-800 text-xs min-w-[200px]">
                          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                            <span className="font-bold text-slate-100">{data.fullName}</span>
                            {data.isToday && (
                              <span className="text-[10px] bg-blue-600 text-white font-bold px-1.5 py-0.5 rounded shadow-2xs">
                                HOJE
                              </span>
                            )}
                          </div>
                          <div className="space-y-1.5 font-mono">
                            <div className="flex justify-between items-center text-emerald-400 font-bold">
                              <span className="font-sans">Faturamento:</span>
                              <span>R$ {data.faturamento.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                            </div>
                            <div className="flex justify-between items-center text-slate-300 text-[11px]">
                              <span className="font-sans">Atendimentos:</span>
                              <span>{data.transacoes}</span>
                            </div>
                            {data.transacoes > 0 && (
                              <div className="flex justify-between items-center text-indigo-300 text-[11px] pt-1 border-t border-slate-800">
                                <span className="font-sans">Ticket Médio:</span>
                                <span>R$ {data.ticketMedio.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="faturamento"
                  name="Faturamento Diário"
                  stroke="#10b981"
                  strokeWidth={3}
                  dot={{ r: 4, fill: '#10b981', stroke: '#ffffff', strokeWidth: 2 }}
                  activeDot={{ r: 7, fill: '#059669', stroke: '#ffffff', strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              Linha de Faturamento Diário
            </span>
            <span className="flex items-center gap-1 text-slate-400">
              <span className="w-2 h-2 rounded-full bg-blue-600" />
              Ponto azul indica o dia de hoje
            </span>
          </div>
        </div>

        {/* GRÁFICO 2: Distribuição de Pagamentos (Donut / Rosca) - 5 colunas */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between shadow-2xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <PieChartIcon className="w-4 h-4 text-indigo-600" />
                <span>Distribuição de Pagamentos</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Percentual faturado por PIX, Cartão e Dinheiro
              </p>
            </div>
          </div>

          {/* Canvas do Donut Chart */}
          <div className="relative w-full h-52 sm:h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload as PaymentSlice;
                      return (
                        <div className="bg-slate-900 text-white p-3 rounded-xl shadow-xl border border-slate-800 text-xs min-w-[170px]">
                          <div className="flex items-center gap-2 pb-1.5 mb-1.5 border-b border-slate-800">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: data.color }}
                            />
                            <span className="font-bold text-slate-100">{data.name}</span>
                          </div>
                          <div className="space-y-1 font-mono text-[11px]">
                            <div className="flex justify-between text-emerald-400 font-bold">
                              <span>Total:</span>
                              <span>R$ {data.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                            </div>
                            <div className="flex justify-between text-slate-300">
                              <span>Participação:</span>
                              <span>{data.percentage}%</span>
                            </div>
                            <div className="flex justify-between text-slate-400">
                              <span>Transações:</span>
                              <span>{data.count}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Pie
                  data={paymentDistributionData}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={4}
                  dataKey="value"
                  animationDuration={800}
                  onMouseEnter={(_, index) => setActiveDonutIndex(index)}
                  onMouseLeave={() => setActiveDonutIndex(null)}
                >
                  {paymentDistributionData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={entry.color}
                      stroke="#ffffff"
                      strokeWidth={activeDonutIndex === index ? 3 : 1}
                      style={{
                        outline: 'none',
                        transform: activeDonutIndex === index ? 'scale(1.04)' : 'scale(1)',
                        transformOrigin: 'center center',
                        transition: 'transform 0.2s ease',
                      }}
                    />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>

            {/* Texto central dentro do orifício da Rosca */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Total da Semana
              </span>
              <span className="text-sm font-extrabold text-slate-900 font-mono">
                R$ {totalWeeklyRevenue >= 1000 ? `${(totalWeeklyRevenue / 1000).toFixed(1)}k` : totalWeeklyRevenue}
              </span>
            </div>
          </div>

          {/* Legenda detalhada com valores e ícones */}
          <div className="space-y-2 pt-3 border-t border-slate-100">
            {paymentDistributionData.map((slice, index) => {
              const IconComponent = slice.icon;
              return (
                <div
                  key={slice.key}
                  onMouseEnter={() => setActiveDonutIndex(index)}
                  onMouseLeave={() => setActiveDonutIndex(null)}
                  className={`flex items-center justify-between p-2 rounded-lg text-xs transition-colors cursor-pointer ${
                    activeDonutIndex === index ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: slice.color }}
                    />
                    <IconComponent className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    <span className="font-semibold text-slate-800 truncate">{slice.name}</span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                    <span className="font-bold text-slate-900">
                      R$ {slice.value.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}
                    </span>
                    <span
                      className="text-[11px] font-bold px-1.5 py-0.5 rounded text-white"
                      style={{ backgroundColor: slice.color }}
                    >
                      {slice.percentage}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
