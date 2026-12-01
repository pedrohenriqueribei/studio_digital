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
  PieChart as PieChartIcon,
  CalendarDays,
  Sparkles,
  Filter,
  Download,
  Printer,
  Receipt,
  UserCheck,
  Activity,
  Layers,
  Flame,
  Briefcase,
  HelpCircle,
  RefreshCw,
  Search,
  ArrowDownRight,
  Eye,
  Check,
  Tv,
  Award,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  BarChart,
  PieChart,
  Pie,
  Line,
  Bar,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  Cell,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { Appointment, Comanda, PaymentMethodType, Professional, Service, Client } from '../../types';
import {
  addDaysToDate,
  enumerateDateRange,
  formatDateBR,
  getStudioDateParts,
  getTodayDateString,
  getWeekdayFromDateString,
  toStudioDateString,
} from '../../utils/date';
import { formatCurrency } from '../../utils/availability';
import { QueueVsAppointmentsReport } from './QueueVsAppointmentsReport';
import { LoyaltyAnalyticsReport } from './LoyaltyAnalyticsReport';
import { getBusinessLoyaltyConfig, getClientLoyaltyStatus } from '../../utils/loyalty';
import {
  comandaInvolvesProfessional,
  getComandaEffectiveFactor,
  getComandaRevenueForProfessional,
  isAppointmentCoveredByClosedComanda,
  resolveItemCommissionPercentage,
} from '../../utils/commissions';
import { getComandaCashDate, getPaymentBreakdownFromComanda } from '../../utils/financialMetrics';
import { calcPercentCents, fromCents, toCents } from '../../utils/money';

type PeriodOption = 'hoje' | '7d' | '30d' | 'mes' | '90d' | 'ano' | 'customizado';
type ActiveSubView =
  | 'visao_geral'
  | 'fila_vs_agendados'
  | 'profissionais'
  | 'servicos'
  | 'receita'
  | 'horarios_retencao'
  | 'fidelidade';

export interface ProfessionalMetricItem {
  id: string;
  name: string;
  role: string;
  avatar?: string;
  appointmentsCount: number;
  completedCount: number;
  cancelledCount: number;
  occupancyRate: number;
  hoursBooked: number;
  totalHoursAvailable: number;
  revenue: number;
  commission: number;
  studioNet: number;
  ticketMedio: number;
  commissionRate: number;
}

export interface ServiceMetricItem {
  id: string;
  name: string;
  category: string;
  price: number;
  durationMinutes: number;
  appointmentsCount: number;
  revenue: number;
  commission: number;
  ticketMedio: number;
}

const PIE_COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4', '#6366f1', '#14b8a6'];

export const ReportsManager: React.FC = () => {
  const {
    currentBusiness,
    activeAppointments,
    activeProfessionals,
    activeServices,
    activeComandas,
    activeClients,
    activeQueueItems,
    currentRole,
    currentProfessional,
    openNewAppointmentModal,
    setActiveTab,
  } = useApp();

  // Estados dos Filtros
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodOption>('30d');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [selectedProId, setSelectedProId] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [activeSubView, setActiveSubView] = useState<ActiveSubView>('visao_geral');
  const [useSimulatedFallback] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  // RBAC: perfil 'profissional' fica restrito estritamente aos seus próprios dados
  const effectiveProId =
    currentRole === 'profissional' && currentProfessional
      ? currentProfessional.id
      : selectedProId;

  const loyaltyParticipatingCount = useMemo(() => {
    const cfg = getBusinessLoyaltyConfig(currentBusiness);
    return activeClients.filter((c) => {
      const st = getClientLoyaltyStatus(c, cfg);
      return st.totalEarned > 0 || st.points > 0 || st.rewardsRedeemed > 0;
    }).length;
  }, [activeClients, currentBusiness]);

  // Calcula limites de data no fuso horário do estúdio (America/Sao_Paulo)
  const { startDate, endDate, dateRangeLabel, dayCount } = useMemo(() => {
    const todayStr = getTodayDateString();
    const parts = getStudioDateParts();
    let sDate = todayStr;
    let eDate = todayStr;
    let days = 1;

    switch (selectedPeriod) {
      case 'hoje':
        sDate = todayStr;
        eDate = todayStr;
        days = 1;
        break;
      case '7d':
        days = 7;
        sDate = addDaysToDate(todayStr, -6);
        eDate = todayStr;
        break;
      case '30d':
        days = 30;
        sDate = addDaysToDate(todayStr, -29);
        eDate = todayStr;
        break;
      case 'mes': {
        sDate = `${parts.year}-${parts.month}-01`;
        eDate = todayStr;
        days = Math.max(1, Number(parts.day) || 1);
        break;
      }
      case '90d':
        days = 90;
        sDate = addDaysToDate(todayStr, -89);
        eDate = todayStr;
        break;
      case 'ano': {
        sDate = `${parts.year}-01-01`;
        eDate = todayStr;
        const startUtc = Date.UTC(Number(parts.year), 0, 1);
        const endUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
        days = Math.max(1, Math.floor((endUtc - startUtc) / (1000 * 60 * 60 * 24)) + 1);
        break;
      }
      case 'customizado': {
        if (customStartDate && customEndDate) {
          const cleanStart = toStudioDateString(customStartDate);
          const cleanEnd = toStudioDateString(customEndDate);
          if (cleanStart && cleanEnd && cleanStart <= cleanEnd) {
            const [sy, sm, sd] = cleanStart.split('-').map(Number);
            const [ey, em, ed] = cleanEnd.split('-').map(Number);
            const diff = Math.max(
              1,
              Math.floor((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / (1000 * 60 * 60 * 24)) + 1
            );
            return {
              startDate: cleanStart,
              endDate: cleanEnd,
              dateRangeLabel: `${formatDateBR(cleanStart)} até ${formatDateBR(cleanEnd)}`,
              dayCount: diff,
            };
          }
        }
        days = 30;
        sDate = addDaysToDate(todayStr, -29);
        eDate = todayStr;
        break;
      }
    }

    return {
      startDate: sDate,
      endDate: eDate,
      dateRangeLabel: `${formatDateBR(sDate)} até ${formatDateBR(eDate)}`,
      dayCount: days,
    };
  }, [selectedPeriod, customStartDate, customEndDate]);

  // Lista de Categorias de Serviços cadastradas
  const categoriesList = useMemo(() => {
    const set = new Set<string>();
    activeServices.forEach((s) => {
      if (s.category) set.add(s.category.trim());
    });
    return Array.from(set).sort();
  }, [activeServices]);

  const allClosedComandas = useMemo(
    () => activeComandas.filter((c) => c.status === 'fechada'),
    [activeComandas]
  );

  // 1. Filtragem Real de Agendamentos (normalizada para America/Sao_Paulo)
  const filteredAppointments = useMemo(() => {
    return activeAppointments.filter((a) => {
      const appDate = toStudioDateString(a.date);
      if (!appDate || appDate < startDate || appDate > endDate) return false;
      if (effectiveProId !== 'all' && a.professionalId !== effectiveProId) return false;
      if (selectedStatus !== 'all' && a.status !== selectedStatus) return false;

      if (selectedCategory !== 'all') {
        const srv = activeServices.find((s) => s.id === a.serviceId);
        if (!srv || srv.category !== selectedCategory) return false;
      }

      return true;
    });
  }, [activeAppointments, startDate, endDate, effectiveProId, selectedCategory, selectedStatus, activeServices]);

  // 2. Filtragem Real de Comandas em regime de caixa (America/Sao_Paulo)
  const filteredComandas = useMemo(() => {
    return activeComandas.filter((c) => {
      const dateStr = getComandaCashDate(c);
      if (!dateStr || dateStr < startDate || dateStr > endDate) return false;
      if (effectiveProId !== 'all' && !comandaInvolvesProfessional(c, effectiveProId)) return false;
      return true;
    });
  }, [activeComandas, startDate, endDate, effectiveProId]);

  const getScopedComandaAmount = React.useCallback(
    (cmd: Comanda) => {
      if (effectiveProId !== 'all') {
        return getComandaRevenueForProfessional(
          cmd,
          effectiveProId,
          activeServices,
          activeProfessionals
        ).revenue;
      }
      return cmd.total || 0;
    },
    [effectiveProId, activeServices, activeProfessionals]
  );

  const hasRealData = filteredAppointments.length > 0 || filteredComandas.length > 0;

  // Gerador de Dados Simulados Realistas para estúdios novos/recém-criados
  const simulatedData = useMemo(() => {
    if (hasRealData || !useSimulatedFallback) return null;

    const basePros = activeProfessionals.length > 0
      ? activeProfessionals
      : [
          { id: 'pro_1', name: 'Ana Beatriz', role: 'profissional', commissionPercentage: 40, avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop' },
          { id: 'pro_2', name: 'Carlos Ramos', role: 'profissional', commissionPercentage: 45, avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop' },
          { id: 'pro_3', name: 'Juliana Costa', role: 'profissional', commissionPercentage: 50, avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=100&h=100&fit=crop' },
        ];

    const baseServices = activeServices.length > 0
      ? activeServices
      : [
          { id: 'srv_1', name: 'Corte & Escova Modeladora', category: 'Cabelo', price: 120, durationMinutes: 50, commissionPercentage: 40 },
          { id: 'srv_2', name: 'Coloração & Mechas', category: 'Cabelo', price: 280, durationMinutes: 90, commissionPercentage: 45 },
          { id: 'srv_3', name: 'Barba & Toalha Quente', category: 'Barbearia', price: 65, durationMinutes: 30, commissionPercentage: 50 },
          { id: 'srv_4', name: 'Limpeza de Pele Profunda', category: 'Estética', price: 180, durationMinutes: 60, commissionPercentage: 45 },
          { id: 'srv_5', name: 'Manicure & Spa dos Pés', category: 'Unhas', price: 85, durationMinutes: 45, commissionPercentage: 40 },
        ];

    // Curva diária
    const timeline = [];
    const todayRef = getTodayDateString();
    const count = Math.min(dayCount, 30);

    for (let i = count - 1; i >= 0; i--) {
      const dateStr = addDaysToDate(todayRef, -i);
      const dow = getWeekdayFromDateString(dateStr);
      const dayName = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][dow];
      const [, mm, dd] = dateStr.split('-').map(Number);

      const isWeekend = dow === 5 || dow === 6;
      const volume = isWeekend ? Math.floor(10 + Math.random() * 8) : Math.floor(4 + Math.random() * 6);
      const ticket = 95 + Math.floor(Math.random() * 40);
      const faturamento = volume * ticket;
      const faturamentoRealizado = Math.round(faturamento * 0.92);

      timeline.push({
        date: dateStr,
        label: `${dayName} ${dd}/${mm}`,
        faturamento,
        faturamentoRealizado,
        volume,
        ticketMedio: Math.round(faturamento / (volume || 1)),
      });
    }

    // Métricas por profissional
    const proBreakdown: ProfessionalMetricItem[] = basePros.map((p, idx) => {
      const totalHoursAvailable = Math.round(dayCount * 7.5);
      const occupancyRate = [82, 74, 65, 55, 48][idx % 5] || 65;
      const hoursBooked = Math.round((totalHoursAvailable * occupancyRate) / 100);
      const appointmentsCount = Math.round(hoursBooked * 1.3);
      const completedCount = Math.round(appointmentsCount * 0.92);
      const cancelledCount = Math.max(0, appointmentsCount - completedCount);
      const revenue = appointmentsCount * (90 + idx * 25);
      const commissionRate = (p as any).commissionPercentage || 40;
      const commission = Math.round((revenue * commissionRate) / 100);
      const studioNet = revenue - commission;

      return {
        id: p.id,
        name: p.name,
        role: (p as any).role || 'Profissional',
        avatar: (p as any).avatar,
        appointmentsCount,
        completedCount,
        cancelledCount,
        occupancyRate,
        hoursBooked,
        totalHoursAvailable,
        revenue,
        commission,
        studioNet,
        ticketMedio: Math.round(revenue / (appointmentsCount || 1)),
        commissionRate,
      };
    });

    // Métricas por serviço
    const serviceBreakdown: ServiceMetricItem[] = baseServices.map((s, idx) => {
      const appointmentsCount = [34, 26, 21, 18, 14][idx % 5] || 12;
      const revenue = appointmentsCount * s.price;
      const commission = Math.round((revenue * (s.commissionPercentage || 40)) / 100);

      return {
        id: s.id,
        name: s.name,
        category: s.category || 'Geral',
        price: s.price,
        durationMinutes: s.durationMinutes,
        appointmentsCount,
        revenue,
        commission,
        ticketMedio: s.price,
      };
    });

    return { timeline, proBreakdown, serviceBreakdown };
  }, [hasRealData, useSimulatedFallback, activeProfessionals, activeServices, dayCount]);

  // =========================================================================
  // 1. CÁLCULO DE AGENDAMENTOS POR PROFISSIONAL
  // =========================================================================
  const professionalMetrics = useMemo(() => {
    if (simulatedData) {
      const totalAppointments = simulatedData.proBreakdown.reduce((acc, p) => acc + p.appointmentsCount, 0);
      const totalRevenue = simulatedData.proBreakdown.reduce((acc, p) => acc + p.revenue, 0);
      const totalCommission = simulatedData.proBreakdown.reduce((acc, p) => acc + p.commission, 0);
      const totalStudioNet = totalRevenue - totalCommission;

      const ranking: ProfessionalMetricItem[] = [...simulatedData.proBreakdown].sort((a, b) => b.appointmentsCount - a.appointmentsCount);

      return {
        ranking,
        totalAppointments,
        totalRevenue,
        totalCommission,
        totalStudioNet,
        topPerformer: ranking[0] || null,
      };
    }

    // Cálculo com dados reais em centavos inteiros (comandas fechadas com rateio multi-pro + agendamentos pagos avulsos)
    const map = new Map<
      string,
      ProfessionalMetricItem & { revenueCents: number; commissionCents: number }
    >();

    // Inicializa todos os profissionais ativos (ou apenas o selecionado/autenticado)
    activeProfessionals.forEach((pro) => {
      if (effectiveProId !== 'all' && pro.id !== effectiveProId) return;
      const dailyHours = pro.workHours
        ? (() => {
            const [sh, sm] = (pro.workHours.start || '09:00').split(':').map(Number);
            const [eh, em] = (pro.workHours.end || '19:00').split(':').map(Number);
            return Math.max(0, (eh * 60 + em - (sh * 60 + sm)) / 60);
          })()
        : 8;

      const workingDaysCount = Math.max(1, Math.round(dayCount * (6 / 7)));
      const totalHoursAvailable = Math.round(dailyHours * workingDaysCount);

      map.set(pro.id, {
        id: pro.id,
        name: pro.name,
        role: pro.role || 'Profissional',
        avatar: pro.avatar,
        appointmentsCount: 0,
        completedCount: 0,
        cancelledCount: 0,
        hoursBooked: 0,
        totalHoursAvailable,
        occupancyRate: 0,
        revenue: 0,
        commission: 0,
        studioNet: 0,
        ticketMedio: 0,
        commissionRate: pro.commissionPercentage || 40,
        revenueCents: 0,
        commissionCents: 0,
      });
    });

    const ensureEntry = (proId: string, fallbackName?: string) => {
      let entry = map.get(proId);
      if (!entry) {
        const pro = activeProfessionals.find((p) => p.id === proId);
        entry = {
          id: proId,
          name: pro?.name || fallbackName || 'Profissional',
          role: pro?.role || 'Profissional',
          avatar: pro?.avatar,
          appointmentsCount: 0,
          completedCount: 0,
          cancelledCount: 0,
          hoursBooked: 0,
          totalHoursAvailable: Math.round(8 * dayCount),
          occupancyRate: 0,
          revenue: 0,
          commission: 0,
          studioNet: 0,
          ticketMedio: 0,
          commissionRate: pro?.commissionPercentage || 40,
          revenueCents: 0,
          commissionCents: 0,
        };
        map.set(proId, entry);
      }
      return entry;
    };

    const closedComandas = filteredComandas.filter((c) => c.status === 'fechada');
    const useComandaLedger =
      selectedCategory === 'all' &&
      (selectedStatus === 'all' || selectedStatus === 'concluido') &&
      closedComandas.length > 0;

    if (useComandaLedger) {
      closedComandas.forEach((cmd) => {
        const candidatePros = new Set<string>();
        if (cmd.professionalId) candidatePros.add(cmd.professionalId);
        cmd.professionalIds?.forEach((id) => candidatePros.add(id));
        cmd.items?.forEach((it) => {
          if (it.professionalId) candidatePros.add(it.professionalId);
        });

        candidatePros.forEach((proId) => {
          if (effectiveProId !== 'all' && proId !== effectiveProId) return;
          const share = getComandaRevenueForProfessional(
            cmd,
            proId,
            activeServices,
            activeProfessionals
          );
          if (share.hasParticipation) {
            const entry = ensureEntry(proId, cmd.professionalName);
            entry.revenueCents += toCents(share.revenue);
            entry.commissionCents += toCents(share.commission);
          }
        });
      });
    }

    // Acumula os agendamentos filtrados (volume, horas e receita/comissão somente para pagamentos confirmados sem comanda fechada)
    filteredAppointments.forEach((a) => {
      const entry = ensureEntry(a.professionalId, a.professionalName);

      entry.appointmentsCount += 1;
      if (a.status === 'concluido' || a.paymentStatus === 'pago') {
        entry.completedCount += 1;
      } else if (a.status === 'cancelado') {
        entry.cancelledCount += 1;
      }

      if (a.status !== 'cancelado') {
        entry.hoursBooked += (a.durationMinutes || 45) / 60;
        const isCovered = isAppointmentCoveredByClosedComanda(a, allClosedComandas);
        if (!isCovered && a.paymentStatus === 'pago') {
          const srv = activeServices.find((s) => s.id === a.serviceId);
          const pct =
            typeof a.commissionPercentage === 'number'
              ? a.commissionPercentage
              : srv?.commissionPercentage ?? entry.commissionRate ?? 40;
          const priceCents = toCents(a.price || 0);
          entry.revenueCents += priceCents;
          entry.commissionCents += calcPercentCents(priceCents, pct);
        }
      }
    });

    const ranking: ProfessionalMetricItem[] = Array.from(map.values())
      .map((p) => {
        const hours = Math.round(p.hoursBooked * 10) / 10;
        const occ =
          p.totalHoursAvailable > 0
            ? Math.min(100, Math.round((hours / p.totalHoursAvailable) * 100))
            : 0;
        const revenue = fromCents(p.revenueCents);
        const commission = fromCents(p.commissionCents);
        const net = fromCents(Math.max(0, p.revenueCents - p.commissionCents));
        const tm = p.completedCount > 0 ? fromCents(Math.round(p.revenueCents / p.completedCount)) : 0;
        const effectiveRate =
          p.revenueCents > 0
            ? Math.round((p.commissionCents / p.revenueCents) * 100)
            : p.commissionRate;

        return {
          id: p.id,
          name: p.name,
          role: p.role,
          avatar: p.avatar,
          appointmentsCount: p.appointmentsCount,
          completedCount: p.completedCount,
          cancelledCount: p.cancelledCount,
          occupancyRate: occ,
          hoursBooked: hours,
          totalHoursAvailable: p.totalHoursAvailable,
          revenue,
          commission,
          studioNet: net,
          ticketMedio: tm,
          commissionRate: effectiveRate,
        };
      })
      .sort((a, b) => b.appointmentsCount - a.appointmentsCount || b.revenue - a.revenue);

    const totalAppointments = ranking.reduce((acc, p) => acc + p.appointmentsCount, 0);
    const totalRevenueCents = ranking.reduce((acc, p) => acc + toCents(p.revenue), 0);
    const totalCommissionCents = ranking.reduce((acc, p) => acc + toCents(p.commission), 0);

    return {
      ranking,
      totalAppointments,
      totalRevenue: fromCents(totalRevenueCents),
      totalCommission: fromCents(totalCommissionCents),
      totalStudioNet: fromCents(Math.max(0, totalRevenueCents - totalCommissionCents)),
      topPerformer: ranking[0] || null,
    };
  }, [
    simulatedData,
    activeProfessionals,
    activeServices,
    filteredAppointments,
    filteredComandas,
    allClosedComandas,
    effectiveProId,
    selectedCategory,
    selectedStatus,
    dayCount,
  ]);

  // =========================================================================
  // 2. CÁLCULO DOS SERVIÇOS MAIS PROCURADOS
  // =========================================================================
  const servicesMetrics = useMemo(() => {
    if (simulatedData) {
      const totalServicesSold = simulatedData.serviceBreakdown.reduce((acc, s) => acc + s.appointmentsCount, 0);
      const totalServicesRevenue = simulatedData.serviceBreakdown.reduce((acc, s) => acc + s.revenue, 0);

      const ranking: ServiceMetricItem[] = [...simulatedData.serviceBreakdown].sort((a, b) => b.appointmentsCount - a.appointmentsCount);

      const catMap = new Map<string, { category: string; count: number; revenue: number }>();
      simulatedData.serviceBreakdown.forEach((s) => {
        if (!catMap.has(s.category)) {
          catMap.set(s.category, { category: s.category, count: 0, revenue: 0 });
        }
        const item = catMap.get(s.category)!;
        item.count += s.appointmentsCount;
        item.revenue += s.revenue;
      });

      const categoriesRanking = Array.from(catMap.values()).sort((a, b) => b.revenue - a.revenue);

      return {
        ranking,
        totalServicesSold,
        totalServicesRevenue,
        categoriesRanking,
        topService: ranking[0] || null,
      };
    }

    // Dados Reais (reconciliando itens das comandas fechadas + agendamentos pagos avulsos)
    const map = new Map<
      string,
      ServiceMetricItem & { revenueCents: number; commissionCents: number }
    >();

    activeServices.forEach((srv) => {
      map.set(srv.id, {
        id: srv.id,
        name: srv.name,
        category: srv.category || 'Geral',
        price: srv.price,
        durationMinutes: srv.durationMinutes,
        appointmentsCount: 0,
        revenue: 0,
        commission: 0,
        ticketMedio: srv.price,
        revenueCents: 0,
        commissionCents: 0,
      });
    });

    const closedComandas = filteredComandas.filter((c) => c.status === 'fechada');
    const useComandaLedger =
      selectedCategory === 'all' &&
      (selectedStatus === 'all' || selectedStatus === 'concluido') &&
      closedComandas.length > 0;

    if (useComandaLedger) {
      closedComandas.forEach((cmd) => {
        const factor = getComandaEffectiveFactor(cmd);
        (cmd.items || []).forEach((it) => {
          if (it.type !== 'servico') return;
          if (effectiveProId !== 'all' && (it.professionalId || cmd.professionalId) !== effectiveProId) {
            return;
          }
          const matchedSrv =
            (it.serviceId ? activeServices.find((s) => s.id === it.serviceId) : undefined) ||
            activeServices.find((s) => s.name.trim().toLowerCase() === it.name.trim().toLowerCase());
          const srvId = it.serviceId || matchedSrv?.id;
          if (!srvId) return;

          let srv = map.get(srvId);
          if (!srv) {
            srv = {
              id: srvId,
              name: matchedSrv?.name || it.name || 'Serviço',
              category: matchedSrv?.category || 'Geral',
              price: matchedSrv?.price || it.price || 0,
              durationMinutes: matchedSrv?.durationMinutes || 45,
              appointmentsCount: 0,
              revenue: 0,
              commission: 0,
              ticketMedio: it.price || 0,
              revenueCents: 0,
              commissionCents: 0,
            };
            map.set(srvId, srv);
          }

          if (!it.appointmentId) {
            srv.appointmentsCount += it.quantity || 1;
          }
          const netCents =
            typeof it.netAmount === 'number'
              ? toCents(it.netAmount)
              : Math.round(toCents(it.price || 0) * (it.quantity || 1) * factor);
          const pct = resolveItemCommissionPercentage(
            it,
            activeServices,
            activeProfessionals,
            cmd.professionalId
          );
          const commCents =
            typeof it.commissionValue === 'number'
              ? toCents(it.commissionValue)
              : calcPercentCents(netCents, pct);
          srv.revenueCents += netCents;
          srv.commissionCents += commCents;
        });
      });
    }

    filteredAppointments.forEach((a) => {
      if (a.status === 'cancelado') return;
      const catalogSrv = activeServices.find((s) => s.id === a.serviceId);
      const pro = activeProfessionals.find((p) => p.id === a.professionalId);

      let srv = map.get(a.serviceId);
      if (!srv) {
        srv = {
          id: a.serviceId,
          name: a.serviceName || 'Serviço',
          category: catalogSrv?.category || 'Geral',
          price: a.price || 0,
          durationMinutes: a.durationMinutes || 45,
          appointmentsCount: 0,
          revenue: 0,
          commission: 0,
          ticketMedio: a.price || 0,
          revenueCents: 0,
          commissionCents: 0,
        };
        map.set(a.serviceId, srv);
      }

      srv.appointmentsCount += 1;
      const isCovered = isAppointmentCoveredByClosedComanda(a, allClosedComandas);
      if (!isCovered && a.paymentStatus === 'pago') {
        const priceCents = toCents(a.price || 0);
        const commRate =
          typeof a.commissionPercentage === 'number'
            ? a.commissionPercentage
            : catalogSrv?.commissionPercentage ?? pro?.commissionPercentage ?? 40;
        srv.revenueCents += priceCents;
        srv.commissionCents += calcPercentCents(priceCents, commRate);
      }
    });

    const ranking: ServiceMetricItem[] = Array.from(map.values())
      .filter((s) => s.appointmentsCount > 0 || activeServices.some((as) => as.id === s.id))
      .map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        price: s.price,
        durationMinutes: s.durationMinutes,
        appointmentsCount: s.appointmentsCount,
        revenue: fromCents(s.revenueCents),
        commission: fromCents(s.commissionCents),
        ticketMedio:
          s.appointmentsCount > 0
            ? fromCents(Math.round(s.revenueCents / s.appointmentsCount))
            : s.price,
      }))
      .sort((a, b) => b.appointmentsCount - a.appointmentsCount || b.revenue - a.revenue);

    const totalServicesSold = ranking.reduce((acc, s) => acc + s.appointmentsCount, 0);
    const totalServicesRevenue = fromCents(
      ranking.reduce((acc, s) => acc + toCents(s.revenue), 0)
    );

    const catMap = new Map<string, { category: string; count: number; revenueCents: number }>();
    ranking.forEach((s) => {
      const cat = s.category || 'Outros';
      if (!catMap.has(cat)) {
        catMap.set(cat, { category: cat, count: 0, revenueCents: 0 });
      }
      const item = catMap.get(cat)!;
      item.count += s.appointmentsCount;
      item.revenueCents += toCents(s.revenue);
    });

    const categoriesRanking = Array.from(catMap.values())
      .map((c) => ({
        category: c.category,
        count: c.count,
        revenue: fromCents(c.revenueCents),
      }))
      .sort((a, b) => b.revenue - a.revenue);

    return {
      ranking,
      totalServicesSold,
      totalServicesRevenue,
      categoriesRanking,
      topService: ranking[0] || null,
    };
  }, [
    simulatedData,
    activeServices,
    activeProfessionals,
    filteredAppointments,
    filteredComandas,
    allClosedComandas,
    effectiveProId,
    selectedCategory,
    selectedStatus,
  ]);

  // =========================================================================
  // 3. CÁLCULO DE RECEITA TOTAL, FORMAS DE PAGAMENTO & CAIXA
  // =========================================================================
  const revenueMetrics = useMemo(() => {
    if (simulatedData) {
      const totalGrossRevenue = simulatedData.timeline.reduce((acc, d) => acc + d.faturamento, 0);
      const totalRealizedRevenue = simulatedData.timeline.reduce((acc, d) => acc + d.faturamentoRealizado, 0);
      const totalVolume = simulatedData.timeline.reduce((acc, d) => acc + d.volume, 0);
      const overallTicketMedio = totalVolume > 0 ? totalGrossRevenue / totalVolume : 0;
      const totalCommissions = simulatedData.proBreakdown.reduce((acc, p) => acc + p.commission, 0);
      const netProfit = Math.max(0, totalRealizedRevenue - totalCommissions);

      return {
        totalGrossRevenue,
        totalRealizedRevenue,
        pendingRevenue: Math.max(0, totalGrossRevenue - totalRealizedRevenue),
        totalVolume,
        overallTicketMedio,
        totalCommissions,
        totalCardFees: 0,
        netProfit,
        paymentMethods: [],
        timeline: simulatedData.timeline,
      };
    }

    // Dados Reais em centavos inteiros (comandas fechadas + agendamentos descobertos)
    const closedComandas = filteredComandas.filter((c) => c.status === 'fechada');
    const useComandaLedger =
      selectedCategory === 'all' &&
      (selectedStatus === 'all' || selectedStatus === 'concluido') &&
      closedComandas.length > 0;

    let comandaRevenueCents = 0;
    let totalCardFeesCents = 0;

    if (useComandaLedger) {
      closedComandas.forEach((c) => {
        const scopedCents = toCents(getScopedComandaAmount(c));
        comandaRevenueCents += scopedCents;
        const feeCents = Math.max(0, toCents(c.cardFeeTotal || 0));
        if (effectiveProId !== 'all') {
          const totalCents = Math.max(1, toCents(c.total || 0));
          totalCardFeesCents += Math.round((feeCents * scopedCents) / totalCents);
        } else {
          totalCardFeesCents += feeCents;
        }
      });
    }

    const nonCancelledApps = filteredAppointments.filter((a) => a.status !== 'cancelado');

    let uncoveredScheduledCents = 0;
    let uncoveredRealizedCents = 0;

    nonCancelledApps.forEach((a) => {
      if (isAppointmentCoveredByClosedComanda(a, allClosedComandas)) {
        return;
      }
      const priceCents = toCents(a.price || 0);
      uncoveredScheduledCents += priceCents;
      if (a.paymentStatus === 'pago') {
        uncoveredRealizedCents += priceCents;
      }
    });

    const totalGrossRevenueCents = comandaRevenueCents + uncoveredScheduledCents;
    const totalRealizedRevenueCents = comandaRevenueCents + uncoveredRealizedCents;
    const pendingRevenueCents = Math.max(0, totalGrossRevenueCents - totalRealizedRevenueCents);
    const totalVolume = nonCancelledApps.length || closedComandas.length;
    const overallTicketMedio =
      totalVolume > 0 ? fromCents(Math.round(totalRealizedRevenueCents / totalVolume)) : 0;

    const totalCommissionsCents = toCents(professionalMetrics.totalCommission);
    const netProfitCents = Math.max(
      0,
      totalRealizedRevenueCents - totalCommissionsCents - totalCardFeesCents
    );

    // Formas de pagamento reais com suporte completo a pagamentos divididos (payments[])
    const methodCents: Record<PaymentMethodType, number> = {
      pix: 0,
      cartao_credito: 0,
      cartao_debito: 0,
      dinheiro: 0,
    };

    closedComandas.forEach((c) => {
      const breakdown = getPaymentBreakdownFromComanda(
        c,
        effectiveProId !== 'all' ? toCents(getScopedComandaAmount(c)) : undefined
      );
      (Object.keys(breakdown) as PaymentMethodType[]).forEach((m) => {
        methodCents[m] += breakdown[m];
      });
    });

    const totalPaidCents = Object.values(methodCents).reduce((a, b) => a + b, 0);
    const paymentMethods =
      totalPaidCents > 0
        ? [
            {
              name: 'PIX Instantâneo',
              value: Math.round((methodCents.pix / totalPaidCents) * 100),
              amount: fromCents(methodCents.pix),
              color: '#10b981',
            },
            {
              name: 'Cartão de Crédito',
              value: Math.round((methodCents.cartao_credito / totalPaidCents) * 100),
              amount: fromCents(methodCents.cartao_credito),
              color: '#3b82f6',
            },
            {
              name: 'Cartão de Débito',
              value: Math.round((methodCents.cartao_debito / totalPaidCents) * 100),
              amount: fromCents(methodCents.cartao_debito),
              color: '#8b5cf6',
            },
            {
              name: 'Dinheiro em Espécie',
              value: Math.round((methodCents.dinheiro / totalPaidCents) * 100),
              amount: fromCents(methodCents.dinheiro),
              color: '#f59e0b',
            },
          ].filter((item) => item.amount > 0 || item.value > 0)
        : [];

    // Linha do tempo diária em America/Sao_Paulo e centavos inteiros
    const map = new Map<
      string,
      { faturamentoCents: number; faturamentoRealizadoCents: number; volume: number }
    >();
    enumerateDateRange(startDate, endDate).forEach((dateStr) => {
      map.set(dateStr, { faturamentoCents: 0, faturamentoRealizadoCents: 0, volume: 0 });
    });

    if (selectedCategory === 'all') {
      filteredComandas.forEach((c) => {
        if (c.status === 'cancelada' || c.status === 'estornada') return;
        const d = getComandaCashDate(c);
        if (d && map.has(d)) {
          const item = map.get(d)!;
          const valCents = toCents(getScopedComandaAmount(c));
          item.faturamentoCents += valCents;
          if (c.status === 'fechada') item.faturamentoRealizadoCents += valCents;
          item.volume += 1;
        }
      });
    }

    filteredAppointments.forEach((a) => {
      const appDate = toStudioDateString(a.date);
      if (appDate && map.has(appDate) && a.status !== 'cancelado') {
        if (
          isAppointmentCoveredByClosedComanda(a, allClosedComandas) ||
          (selectedCategory === 'all' &&
            a.comandaId &&
            filteredComandas.some(
              (c) => c.id === a.comandaId && c.status !== 'cancelada' && c.status !== 'estornada'
            ))
        ) {
          return;
        }
        const item = map.get(appDate)!;
        const priceCents = toCents(a.price || 0);
        item.faturamentoCents += priceCents;
        if (a.paymentStatus === 'pago') item.faturamentoRealizadoCents += priceCents;
        item.volume += 1;
      }
    });

    const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const timeline = Array.from(map.entries()).map(([date, val]) => {
      const dow = getWeekdayFromDateString(date);
      const dayName = dayNames[dow] || '';
      const [, mm, dd] = date.split('-').map(Number);
      const faturamento = fromCents(val.faturamentoCents);
      const faturamentoRealizado = fromCents(val.faturamentoRealizadoCents);
      return {
        date,
        label: `${dayName} ${dd}/${mm}`,
        faturamento,
        faturamentoRealizado,
        volume: val.volume,
        ticketMedio:
          val.volume > 0 ? fromCents(Math.round(val.faturamentoCents / val.volume)) : 0,
      };
    });

    return {
      totalGrossRevenue: fromCents(totalGrossRevenueCents),
      totalRealizedRevenue: fromCents(totalRealizedRevenueCents),
      pendingRevenue: fromCents(pendingRevenueCents),
      totalVolume,
      overallTicketMedio,
      totalCommissions: fromCents(totalCommissionsCents),
      totalCardFees: fromCents(totalCardFeesCents),
      netProfit: fromCents(netProfitCents),
      paymentMethods,
      timeline,
    };
  }, [
    simulatedData,
    filteredComandas,
    filteredAppointments,
    allClosedComandas,
    professionalMetrics.totalCommission,
    startDate,
    endDate,
    selectedCategory,
    selectedStatus,
    effectiveProId,
    getScopedComandaAmount,
  ]);

  // =========================================================================
  // 4. HORÁRIOS DE PICO & RETENÇÃO DE CLIENTES (SOMENTE DADOS REAIS)
  // =========================================================================
  const timeAndRetentionMetrics = useMemo(() => {
    const hourSlots = [
      '08:00',
      '09:00',
      '10:00',
      '11:00',
      '12:00',
      '13:00',
      '14:00',
      '15:00',
      '16:00',
      '17:00',
      '18:00',
      '19:00',
      '20:00',
    ];
    const hourlyCounts: Record<string, number> = {};
    hourSlots.forEach((h) => (hourlyCounts[h] = 0));

    filteredAppointments.forEach((a) => {
      if (a.status === 'cancelado' || !a.startTime) return;
      const hPrefix = a.startTime.slice(0, 2) + ':00';
      if (hourlyCounts[hPrefix] !== undefined) {
        hourlyCounts[hPrefix] += 1;
      }
    });

    const hourlyData = hourSlots.map((h) => ({
      hora: h,
      atendimentos: hourlyCounts[h] || 0,
    }));

    const weekDays = [
      { key: 1, name: 'Segunda', count: 0 },
      { key: 2, name: 'Terça', count: 0 },
      { key: 3, name: 'Quarta', count: 0 },
      { key: 4, name: 'Quinta', count: 0 },
      { key: 5, name: 'Sexta', count: 0 },
      { key: 6, name: 'Sábado', count: 0 },
      { key: 0, name: 'Domingo', count: 0 },
    ];

    filteredAppointments.forEach((a) => {
      if (a.status === 'cancelado' || !a.date) return;
      const d = getWeekdayFromDateString(a.date);
      const item = weekDays.find((x) => x.key === d);
      if (item) item.count += 1;
    });

    const dayOfWeekData = weekDays.map((d) => ({
      dia: d.name,
      atendimentos: d.count,
    }));

    let recurringCount = 0;
    let newCount = 0;

    activeClients.forEach((c) => {
      if (c.totalVisits > 1) {
        recurringCount += 1;
      } else {
        newCount += 1;
      }
    });

    const totalClientsBase = recurringCount + newCount;
    const retentionRate =
      totalClientsBase > 0 ? Math.round((recurringCount / totalClientsBase) * 100) : 0;

    return {
      hourlyData,
      dayOfWeekData,
      recurringCount,
      newCount,
      retentionRate,
    };
  }, [filteredAppointments, activeClients]);

  // =========================================================================
  // EXPORTAÇÃO CSV PROFISSIONAL
  // =========================================================================
  const exportToCSV = () => {
    try {
      const headers = [
        'ID_Agendamento',
        'Data',
        'Horario_Inicio',
        'Cliente',
        'Telefone_Cliente',
        'Profissional',
        'Servico',
        'Valor_R$',
        'Status',
        'Status_Pagamento',
      ];

      const rows = filteredAppointments.map((a) => [
        a.id,
        a.date,
        a.startTime,
        `"${a.clientName.replace(/"/g, '""')}"`,
        `"${(a.clientPhone || '').replace(/"/g, '""')}"`,
        `"${(a.professionalName || '').replace(/"/g, '""')}"`,
        `"${a.serviceName.replace(/"/g, '""')}"`,
        (a.price || 0).toFixed(2),
        a.status,
        a.paymentStatus || 'pendente',
      ]);

      // Adiciona resumo de profissionais
      const proRows = professionalMetrics.ranking.map((p) => [
        `"RESUMO_PRO"`,
        `"${dateRangeLabel}"`,
        `"-"`,
        `"-"`,
        `"-"`,
        `"${p.name}"`,
        `"Total Atendimentos: ${p.appointmentsCount}"`,
        p.revenue.toFixed(2),
        `"Comissao: ${p.commission.toFixed(2)}"`,
        `"Ocupacao: ${p.occupancyRate}%"`,
      ]);

      const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(',')), '', '--- RESUMO POR PROFISSIONAL ---', ...proRows.map((r) => r.join(','))].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `relatorio_studio_digital_${startDate}_a_${endDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setExportNotice('Relatório CSV gerado e baixado com sucesso!');
      setTimeout(() => setExportNotice(null), 4000);
    } catch (err) {
      console.error('Erro ao exportar CSV:', err);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Notificação Temporária de Exportação */}
      {exportNotice && (
        <div className="p-3 bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-md flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{exportNotice}</span>
          </div>
          <button onClick={() => setExportNotice(null)} className="text-white hover:opacity-80">
            ✕
          </button>
        </div>
      )}

      {/* Top Banner & Período Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-4 print:border-none print:shadow-none print:p-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-amber-600 uppercase tracking-wider font-mono">
                Módulo de Relatórios & Business Intelligence
              </span>
              <span className="text-[10px] bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full font-mono font-bold">
                {currentBusiness?.tradeName || 'Studio Digital'}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Relatórios de Gestão & Indicadores do Studio
            </h1>
            <p className="text-xs text-slate-500 max-w-2xl">
              Análise completa de agendamentos por profissional, serviços mais procurados, faturamento bruto e líquido, comissões apuradas e fluxo de clientes.
            </p>
          </div>

          {/* Quick Action Buttons (Export CSV & Print) */}
          <div className="flex items-center gap-2.5 flex-wrap self-start lg:self-center print:hidden">
            <button
              onClick={exportToCSV}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 rounded-xl text-xs font-bold transition-all shadow-2xs flex items-center gap-2 cursor-pointer"
              title="Baixar planilha de dados em formato CSV"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              <span>Exportar CSV</span>
            </button>

            <button
              onClick={handlePrint}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-2 cursor-pointer"
              title="Imprimir ou Salvar em PDF"
            >
              <Printer className="w-4 h-4 text-amber-400" />
              <span>Imprimir / PDF</span>
            </button>
          </div>
        </div>

        {/* Barra de Filtros: Período, Profissional, Categoria e Status */}
        <div className="pt-4 border-t border-slate-100 flex flex-col gap-3 print:hidden">
          {/* Seletor Rápido de Períodos */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
              <span className="text-[11px] font-bold text-slate-400 mr-1 flex items-center gap-1 shrink-0">
                <Calendar className="w-3.5 h-3.5" /> Período:
              </span>
              {[
                { id: 'hoje', label: 'Hoje' },
                { id: '7d', label: 'Últimos 7 dias' },
                { id: '30d', label: '30 dias' },
                { id: 'mes', label: 'Este Mês' },
                { id: '90d', label: 'Trimestre' },
                { id: 'ano', label: 'Este Ano' },
                { id: 'customizado', label: 'Customizado' },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedPeriod(p.id as PeriodOption)}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs whitespace-nowrap transition-all cursor-pointer ${
                    selectedPeriod === p.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Indicador de Range Ativo */}
            <div className="text-xs font-mono font-semibold text-slate-500 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
              📅 {dateRangeLabel} ({dayCount} {dayCount === 1 ? 'dia' : 'dias'})
            </div>
          </div>

          {/* Período Customizado (Inputs De / Até) */}
          {selectedPeriod === 'customizado' && (
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-slate-700">Selecione as Datas:</span>
              <div className="flex items-center gap-2">
                <label className="text-slate-500">De:</label>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-slate-500">Até:</label>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono"
                />
              </div>
            </div>
          )}

          {/* Filtros em Linha: Profissional, Categoria de Serviço e Status */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            {/* Filtro Profissional (bloqueado ao próprio ID para perfil profissional) */}
            {currentRole === 'profissional' && currentProfessional ? (
              <div className="flex items-center gap-1.5 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200">
                <Users className="w-3.5 h-3.5 text-amber-600" />
                <span className="text-[11px] font-bold text-amber-800">
                  Profissional: {currentProfessional.name}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-[11px] font-bold text-slate-500">Profissional:</span>
                <select
                  value={effectiveProId}
                  onChange={(e) => setSelectedProId(e.target.value)}
                  className="bg-transparent font-bold text-xs text-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="all">Todos ({activeProfessionals.length || 0})</option>
                  {activeProfessionals.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Filtro Categoria */}
            <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
              <Scissors className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px] font-bold text-slate-500">Categoria:</span>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="bg-transparent font-bold text-xs text-slate-800 focus:outline-none cursor-pointer"
              >
                <option value="all">Todas as Categorias</option>
                {categoriesList.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Filtro Status do Agendamento */}
            <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px] font-bold text-slate-500">Status:</span>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="bg-transparent font-bold text-xs text-slate-800 focus:outline-none cursor-pointer"
              >
                <option value="all">Todos os Status</option>
                <option value="concluido">Concluídos</option>
                <option value="confirmado">Confirmados</option>
                <option value="em_atendimento">Em Atendimento</option>
                <option value="agendado">Agendados</option>
                <option value="cancelado">Cancelados</option>
              </select>
            </div>

            {/* Reset de Filtros */}
            {((currentRole !== 'profissional' && selectedProId !== 'all') ||
              selectedCategory !== 'all' ||
              selectedStatus !== 'all') && (
              <button
                onClick={() => {
                  if (currentRole !== 'profissional') setSelectedProId('all');
                  setSelectedCategory('all');
                  setSelectedStatus('all');
                }}
                className="text-xs text-rose-600 hover:text-rose-800 font-bold underline cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        {/* Banner de Demonstração / Dados Reais caso novo studio */}
        {simulatedData && (
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Modo Demonstração Inteligente:</strong> Como o estúdio possui poucos atendimentos reais no período selecionado, estamos projetando métricas analíticas realistas baseadas na sua equipe e catálogo.
              </span>
            </div>
            <button
              onClick={() => openNewAppointmentModal()}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs shrink-0 transition-colors cursor-pointer self-start sm:self-auto"
            >
              + Registrar Agendamento Real
            </button>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* KPI STRIP PRINCIPAL (6 INDICADORES CHAVE DO NEGÓCIO)                  */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {/* KPI 1: Faturamento Bruto */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Receita Total
            </span>
            <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <span className="text-xl font-black text-slate-900 font-mono block">
            {formatCurrency(revenueMetrics.totalGrossRevenue)}
          </span>
          <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-semibold truncate">
            <ArrowUpRight className="w-3 h-3 shrink-0" />
            <span className="truncate">{formatCurrency(revenueMetrics.totalRealizedRevenue)} realizado</span>
          </div>
        </div>

        {/* KPI 2: Total de Agendamentos */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Agendamentos
            </span>
            <div className="w-7 h-7 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <span className="text-xl font-black text-slate-900 font-mono block">
            {professionalMetrics.totalAppointments}
          </span>
          <span className="text-[11px] text-slate-500 block truncate">
            Média de {(professionalMetrics.totalAppointments / Math.max(1, dayCount)).toFixed(1)}/dia
          </span>
        </div>

        {/* KPI 3: Serviço Campeão */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Serviço Campeão
            </span>
            <div className="w-7 h-7 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Scissors className="w-4 h-4" />
            </div>
          </div>
          <span className="text-sm font-bold text-slate-900 truncate block" title={servicesMetrics.topService?.name}>
            {servicesMetrics.topService ? servicesMetrics.topService.name : 'Nenhum'}
          </span>
          <span className="text-[11px] text-amber-700 font-semibold font-mono block truncate">
            {servicesMetrics.topService ? `${servicesMetrics.topService.appointmentsCount} atendimentos` : 'Sem registros'}
          </span>
        </div>

        {/* KPI 4: Profissional Destaque */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Top Especialista
            </span>
            <div className="w-7 h-7 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <span className="text-sm font-bold text-slate-900 truncate block">
            {professionalMetrics.topPerformer ? professionalMetrics.topPerformer.name : 'Nenhum'}
          </span>
          <span className="text-[11px] text-purple-700 font-semibold font-mono block truncate">
            {professionalMetrics.topPerformer ? formatCurrency(professionalMetrics.topPerformer.revenue) : 'R$ 0,00'}
          </span>
        </div>

        {/* KPI 5: Ticket Médio Geral */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Ticket Médio
            </span>
            <div className="w-7 h-7 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <span className="text-xl font-black text-cyan-700 font-mono block">
            {formatCurrency(revenueMetrics.overallTicketMedio)}
          </span>
          <span className="text-[11px] text-slate-500 block truncate">
            Por cliente atendido
          </span>
        </div>

        {/* KPI 6: Lucro Líquido do Studio (Após Comissões e Taxas) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Margem do Studio
            </span>
            <div className="w-7 h-7 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <span className="text-xl font-black text-indigo-700 font-mono block">
            {formatCurrency(revenueMetrics.netProfit)}
          </span>
          <span className="text-[11px] text-slate-500 block truncate font-mono">
            Comissões: {formatCurrency(revenueMetrics.totalCommissions)}
            {revenueMetrics.totalCardFees > 0 ? ` • Taxas: ${formatCurrency(revenueMetrics.totalCardFees)}` : ''}
          </span>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SELETOR DE SUB-ABAS DOS RELATÓRIOS (NAVEGAÇÃO POR MÓDULOS)             */}
      {/* ===================================================================== */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto print:hidden">
        {[
          { id: 'visao_geral', label: 'Visão Geral & Gráficos', icon: BarChart3 },
          { id: 'fila_vs_agendados', label: 'Fila Virtual vs. Agendados', icon: Tv },
          { id: 'profissionais', label: 'Agendamentos por Profissional', icon: Users, badge: professionalMetrics.ranking.length },
          { id: 'servicos', label: 'Serviços Mais Procurados', icon: Scissors, badge: servicesMetrics.ranking.length },
          { id: 'receita', label: 'Receita & Comissões', icon: DollarSign },
          { id: 'horarios_retencao', label: 'Horários de Pico & Retenção', icon: Clock },
          {
            id: 'fidelidade',
            label: 'Cartão Fidelidade & Retorno',
            icon: Award,
            badge: loyaltyParticipatingCount > 0 ? loyaltyParticipatingCount : undefined,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubView === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubView(tab.id as ActiveSubView)}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap ${
                isActive
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-md font-mono ${
                    isActive ? 'bg-slate-800 text-amber-300' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* ABA 1: VISÃO GERAL & TENDÊNCIAS                                       */}
      {/* ===================================================================== */}
      {activeSubView === 'visao_geral' && (
        <div className="space-y-6">
          {/* Relatório Rápido: Fila Virtual vs. Agendamentos Fixos e Taxa de Ocupação Diária */}
          <QueueVsAppointmentsReport
            appointments={activeAppointments}
            queueItems={activeQueueItems}
            professionals={activeProfessionals}
          />

          {/* Gráfico Principal Composto: Evolução Diária da Receita & Volume */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  <span>Evolução Diária de Faturamento e Quantidade de Atendimentos</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Acompanhe a curva diária de vendas e o fluxo de clientes no período de {dateRangeLabel}
                </p>
              </div>

              <div className="flex items-center gap-4 text-xs font-semibold">
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-emerald-500" />
                  <span className="text-slate-700">Faturamento Bruto (R$)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-md bg-blue-500" />
                  <span className="text-slate-700">Atendimentos</span>
                </div>
              </div>
            </div>

            <div className="w-full h-80">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={revenueMetrics.timeline} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="reportsRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={{ stroke: '#e2e8f0' }} />
                  <YAxis
                    yAxisId="left"
                    stroke="#94a3b8"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `R$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  />
                  <YAxis yAxisId="right" orientation="right" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const data = payload[0]?.payload;
                      return (
                        <div className="bg-slate-900 text-white p-3 rounded-xl shadow-xl border border-slate-800 text-xs space-y-1.5 min-w-[200px]">
                          <span className="font-bold text-slate-300 block border-b border-slate-800 pb-1">
                            {data.label} ({data.date})
                          </span>
                          <div className="flex justify-between items-center text-emerald-400 font-mono font-bold">
                            <span>Receita Bruta:</span>
                            <span>{formatCurrency(data.faturamento)}</span>
                          </div>
                          <div className="flex justify-between items-center text-blue-400 font-mono font-bold">
                            <span>Atendimentos:</span>
                            <span>{data.volume} clientes</span>
                          </div>
                          <div className="flex justify-between items-center text-slate-400 font-mono pt-1 border-t border-slate-800/80">
                            <span>Ticket Médio:</span>
                            <span>{formatCurrency(data.ticketMedio)}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar yAxisId="right" dataKey="volume" fill="#3b82f6" radius={[6, 6, 0, 0]} maxBarSize={28} />
                  <Area yAxisId="left" type="monotone" dataKey="faturamento" stroke="#10b981" strokeWidth={2.5} fill="url(#reportsRevGrad)" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Gráficos Secundários: Formas de Pagamento & Categorias */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Formas de Pagamento */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Distribuição por Forma de Pagamento
                  </h4>
                  <p className="text-xs text-slate-400">
                    Como seus clientes pagaram no período
                  </p>
                </div>
                <Receipt className="w-4 h-4 text-slate-400" />
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
                <div className="w-48 h-48 relative shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={revenueMetrics.paymentMethods}
                        dataKey="amount"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={75}
                        paddingAngle={4}
                      >
                        {revenueMetrics.paymentMethods.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const d = payload[0].payload;
                          return (
                            <div className="bg-slate-900 text-white p-2.5 rounded-xl text-xs space-y-1 shadow-lg">
                              <span className="font-bold block">{d.name}</span>
                              <span className="font-mono text-emerald-400 block font-bold">
                                {formatCurrency(d.amount)} ({d.value}%)
                              </span>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[10px] text-slate-400 uppercase font-bold">Total</span>
                    <span className="text-xs font-black text-slate-900 font-mono">
                      {formatCurrency(revenueMetrics.totalGrossRevenue)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 text-xs w-full">
                  {revenueMetrics.paymentMethods.map((m) => (
                    <div key={m.name} className="flex items-center justify-between gap-4 p-2 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                        <span className="text-slate-700 font-medium">{m.name}</span>
                      </div>
                      <span className="font-mono font-bold text-slate-900">
                        {formatCurrency(m.amount)} ({m.value}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Faturamento por Categoria de Serviço */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Faturamento por Categoria
                  </h4>
                  <p className="text-xs text-slate-400">
                    Linhas de procedimentos mais rentáveis
                  </p>
                </div>
                <Scissors className="w-4 h-4 text-slate-400" />
              </div>

              <div className="w-full h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={servicesMetrics.categoriesRanking} layout="vertical" margin={{ top: 5, right: 30, left: 25, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                    <XAxis type="number" stroke="#94a3b8" fontSize={10} tickFormatter={(v) => `R$${v}`} />
                    <YAxis type="category" dataKey="category" stroke="#475569" fontSize={11} tickLine={false} width={80} />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="bg-slate-900 text-white p-2.5 rounded-xl text-xs space-y-1 shadow-lg">
                            <span className="font-bold block">{d.category}</span>
                            <span className="font-mono text-emerald-400 block font-bold">
                              Receita: {formatCurrency(d.revenue)}
                            </span>
                            <span className="font-mono text-blue-400 block">
                              Atendimentos: {d.count}
                            </span>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="revenue" fill="#8b5cf6" radius={[0, 6, 6, 0]} maxBarSize={22}>
                      {servicesMetrics.categoriesRanking.map((_, index) => (
                        <Cell key={`cat-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ABA ESPECÍFICA: FILA VIRTUAL VS. AGENDADOS & TAXA DE OCUPAÇÃO DIÁRIA  */}
      {/* ===================================================================== */}
      {activeSubView === 'fila_vs_agendados' && (
        <div className="space-y-6">
          <QueueVsAppointmentsReport
            appointments={activeAppointments}
            queueItems={activeQueueItems}
            professionals={activeProfessionals}
            selectedDate={selectedPeriod === 'hoje' ? startDate : undefined}
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* ABA 2: AGENDAMENTOS POR PROFISSIONAL (VOLUME, OCUPAÇÃO & COMISSÕES)   */}
      {/* ===================================================================== */}
      {activeSubView === 'profissionais' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600" />
                  <span>Volume de Agendamentos e Ocupação por Profissional</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Comparativo de quantidade de atendimentos e taxa de ocupação da grade de cada membro da equipe
                </p>
              </div>

              <div className="flex items-center gap-3 text-xs font-semibold">
                <span className="flex items-center gap-1.5 text-emerald-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  Alta Ocupação ({'>'}70%)
                </span>
                <span className="flex items-center gap-1.5 text-amber-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  Equilibrada (45-70%)
                </span>
                <span className="flex items-center gap-1.5 text-slate-500">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                  Capacidade Livre ({'<'}45%)
                </span>
              </div>
            </div>

            <div className="w-full h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={professionalMetrics.ranking} layout="vertical" margin={{ top: 10, right: 30, left: 30, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                  <XAxis type="number" domain={[0, 100]} unit="%" stroke="#94a3b8" fontSize={11} />
                  <YAxis type="category" dataKey="name" stroke="#475569" fontSize={11} tickLine={false} width={100} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white p-3 rounded-xl text-xs space-y-1.5 shadow-xl border border-slate-800">
                          <span className="font-bold block border-b border-slate-800 pb-1">
                            {d.name} ({d.role})
                          </span>
                          <div className="flex justify-between items-center text-blue-400 font-mono font-bold">
                            <span>Taxa de Ocupação:</span>
                            <span>{d.occupancyRate}%</span>
                          </div>
                          <div className="flex justify-between items-center text-slate-300 font-mono">
                            <span>Agendamentos Totais:</span>
                            <span>{d.appointmentsCount}</span>
                          </div>
                          <div className="flex justify-between items-center text-emerald-400 font-mono font-bold">
                            <span>Receita Gerada:</span>
                            <span>{formatCurrency(d.revenue)}</span>
                          </div>
                          <div className="flex justify-between items-center text-purple-400 font-mono">
                            <span>Comissão a Pagar ({d.commissionRate}%):</span>
                            <span>{formatCurrency(d.commission)}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="occupancyRate" radius={[0, 6, 6, 0]} maxBarSize={24}>
                    {professionalMetrics.ranking.map((entry, index) => {
                      let color = '#64748b';
                      if (entry.occupancyRate >= 70) color = '#10b981';
                      else if (entry.occupancyRate >= 45) color = '#f59e0b';
                      return <Cell key={`bar-${index}`} fill={color} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Tabela Detalhada de Produtividade dos Profissionais */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-slate-700" />
                  <span>Detalhamento de Agendamentos, Faturamento e Comissões por Profissional</span>
                </h4>
                <p className="text-xs text-slate-400">
                  Valores apurados com base nos atendimentos realizados no período
                </p>
              </div>
              <button
                onClick={() => setActiveTab('profissionais')}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer self-start sm:self-auto"
              >
                Gerenciar Equipe
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-bold uppercase text-[10px] tracking-wider">
                    <th className="py-3 px-4">Profissional</th>
                    <th className="py-3 px-3 text-center">Agendamentos</th>
                    <th className="py-3 px-3 text-center">Concluídos</th>
                    <th className="py-3 px-3 text-center">Cancelados</th>
                    <th className="py-3 px-4 text-center">Ocupação</th>
                    <th className="py-3 px-4 text-right">Faturamento</th>
                    <th className="py-3 px-4 text-right">Ticket Médio</th>
                    <th className="py-3 px-4 text-right">Comissão Devida</th>
                    <th className="py-3 px-4 text-right">Margem Studio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {professionalMetrics.ranking.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 text-xs">
                        Nenhum profissional cadastrado com atividade no período.
                      </td>
                    </tr>
                  ) : (
                    professionalMetrics.ranking.map((pro, idx) => (
                      <tr key={pro.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <span className="w-5 font-bold font-mono text-slate-400 text-xs">
                              #{idx + 1}
                            </span>
                            <img
                              src={
                                pro.avatar ||
                                'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop'
                              }
                              alt={pro.name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                            <div>
                              <span className="font-bold text-slate-900 block truncate max-w-[140px] sm:max-w-[180px]">
                                {pro.name}
                              </span>
                              <span className="text-[10px] text-slate-400 capitalize">
                                {pro.role}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">
                          {pro.appointmentsCount}
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-emerald-600 font-bold">
                          {pro.completedCount}
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-rose-500">
                          {pro.cancelledCount}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-center gap-2 max-w-[130px] mx-auto">
                            <div className="flex-1 bg-slate-100 h-2 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  pro.occupancyRate >= 70
                                    ? 'bg-emerald-500'
                                    : pro.occupancyRate >= 45
                                    ? 'bg-amber-500'
                                    : 'bg-slate-400'
                                }`}
                                style={{ width: `${Math.min(100, pro.occupancyRate)}%` }}
                              />
                            </div>
                            <span className="font-mono font-bold text-xs text-slate-700">
                              {pro.occupancyRate}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-extrabold text-slate-900">
                          {formatCurrency(pro.revenue)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-600">
                          {formatCurrency(pro.ticketMedio)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-purple-700">
                          {formatCurrency(pro.commission)}
                          <span className="text-[10px] text-slate-400 block font-normal">
                            ({pro.commissionRate}%)
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-indigo-700">
                          {formatCurrency(pro.studioNet)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ABA 3: SERVIÇOS MAIS PROCURADOS & CATÁLOGO                            */}
      {/* ===================================================================== */}
      {activeSubView === 'servicos' && (
        <div className="space-y-6">
          {/* Gráfico de Ranking dos Serviços Mais Procurados */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Scissors className="w-4 h-4 text-amber-600" />
                  <span>Ranking de Popularidade: Serviços Mais Procurados</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Quantidade total de agendamentos por tipo de procedimento
                </p>
              </div>

              <span className="text-xs font-mono font-bold text-slate-700 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                {servicesMetrics.totalServicesSold} procedimentos realizados
              </span>
            </div>

            <div className="w-full h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={servicesMetrics.ranking.slice(0, 8)} margin={{ top: 10, right: 20, left: 0, bottom: 25 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="name"
                    stroke="#94a3b8"
                    fontSize={11}
                    tickLine={false}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                  />
                  <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white p-3 rounded-xl text-xs space-y-1 shadow-lg border border-slate-800">
                          <span className="font-bold block border-b border-slate-800 pb-1">{d.name}</span>
                          <div className="flex justify-between items-center text-amber-400 font-mono font-bold">
                            <span>Agendamentos:</span>
                            <span>{d.appointmentsCount} vezes</span>
                          </div>
                          <div className="flex justify-between items-center text-emerald-400 font-mono font-bold">
                            <span>Receita Total:</span>
                            <span>{formatCurrency(d.revenue)}</span>
                          </div>
                          <div className="flex justify-between items-center text-slate-300 font-mono">
                            <span>Preço de Tabela:</span>
                            <span>{formatCurrency(d.price)}</span>
                          </div>
                          <div className="flex justify-between items-center text-slate-400 font-mono">
                            <span>Duração:</span>
                            <span>{d.durationMinutes} min</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="appointmentsCount" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={36}>
                    {servicesMetrics.ranking.map((_, index) => (
                      <Cell key={`srv-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Tabela Completa de Desempenho dos Serviços */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Scissors className="w-4 h-4 text-slate-700" />
                  <span>Tabela Analítica de Serviços & Conversão Financeira</span>
                </h4>
                <p className="text-xs text-slate-400">
                  Preço, frequência de escolha, participação na receita e comissão média
                </p>
              </div>

              <button
                onClick={() => setActiveTab('servicos')}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer self-start sm:self-auto"
              >
                Editar Catálogo
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-bold uppercase text-[10px] tracking-wider">
                    <th className="py-3 px-4">Posição & Procedimento</th>
                    <th className="py-3 px-3">Categoria</th>
                    <th className="py-3 px-3 text-center">Duração</th>
                    <th className="py-3 px-3 text-right">Preço Unitário</th>
                    <th className="py-3 px-3 text-center">Qtd. Realizada</th>
                    <th className="py-3 px-4 text-right">Faturamento Total</th>
                    <th className="py-3 px-4 text-center">Participação (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {servicesMetrics.ranking.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                        Nenhum serviço cadastrado com atividade no período.
                      </td>
                    </tr>
                  ) : (
                    servicesMetrics.ranking.map((srv, idx) => {
                      const sharePct = servicesMetrics.totalServicesRevenue > 0
                        ? Math.round((srv.revenue / servicesMetrics.totalServicesRevenue) * 100)
                        : 0;

                      return (
                        <tr key={srv.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <span className="w-5 font-bold font-mono text-slate-400 text-xs">
                                #{idx + 1}
                              </span>
                              <div>
                                <span className="font-bold text-slate-900 block truncate max-w-[180px] sm:max-w-[240px]">
                                  {srv.name}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                              {srv.category}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-slate-600">
                            {srv.durationMinutes} min
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                            {formatCurrency(srv.price)}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-black text-amber-600">
                            {srv.appointmentsCount}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-extrabold text-emerald-700">
                            {formatCurrency(srv.revenue)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-center gap-2 max-w-[100px] mx-auto">
                              <div className="flex-1 bg-slate-100 h-2 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full"
                                  style={{ width: `${Math.min(100, sharePct)}%` }}
                                />
                              </div>
                              <span className="font-mono font-bold text-xs text-slate-700">
                                {sharePct}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ABA 4: RECEITA TOTAL & MATRIZ DE COMISSÕES                            */}
      {/* ===================================================================== */}
      {activeSubView === 'receita' && (
        <div className="space-y-6">
          {/* Gráfico de Barras Empilhadas: Repasse de Comissões vs Lucro do Studio */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-emerald-600" />
                  <span>Distribuição de Receita: Lucro do Studio vs Comissões da Equipe</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Veja a partição do faturamento gerado por cada profissional
                </p>
              </div>

              <div className="flex items-center gap-4 text-xs font-semibold">
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-md bg-indigo-600" />
                  <span className="text-slate-700">Margem Líquida Studio</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-md bg-purple-500" />
                  <span className="text-slate-700">Comissão do Profissional</span>
                </div>
              </div>
            </div>

            <div className="w-full h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={professionalMetrics.ranking} margin={{ top: 10, right: 30, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} tickLine={false} />
                  <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `R$${v}`} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white p-3 rounded-xl text-xs space-y-1.5 shadow-xl border border-slate-800">
                          <span className="font-bold block border-b border-slate-800 pb-1">{d.name}</span>
                          <div className="flex justify-between items-center text-slate-300 font-mono font-bold">
                            <span>Faturamento Total:</span>
                            <span>{formatCurrency(d.revenue)}</span>
                          </div>
                          <div className="flex justify-between items-center text-purple-400 font-mono font-bold">
                            <span>Comissão a Repassar:</span>
                            <span>{formatCurrency(d.commission)}</span>
                          </div>
                          <div className="flex justify-between items-center text-indigo-400 font-mono font-bold">
                            <span>Lucro do Studio:</span>
                            <span>{formatCurrency(d.studioNet)}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="studioNet" stackId="a" fill="#4f46e5" radius={[0, 0, 4, 4]} maxBarSize={36} />
                  <Bar dataKey="commission" stackId="a" fill="#a855f7" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Cards de Balanço Financeiro Consolidado */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Card 1: Faturamento Bruto */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                Faturamento Bruto Consolidado
              </span>
              <span className="text-3xl font-black text-slate-900 font-mono block">
                {formatCurrency(revenueMetrics.totalGrossRevenue)}
              </span>
              <p className="text-xs text-slate-500 leading-relaxed">
                Soma de todos os serviços e procedimentos agendados ou concluídos no caixa dentro do período selecionado.
              </p>
            </div>

            {/* Card 2: Total de Comissões a Pagar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
              <span className="text-xs font-bold text-purple-600 uppercase tracking-wider block">
                Total de Comissões Devidas
              </span>
              <span className="text-3xl font-black text-purple-700 font-mono block">
                {formatCurrency(revenueMetrics.totalCommissions)}
              </span>
              <p className="text-xs text-slate-500 leading-relaxed">
                Montante acumulado a ser repassado à equipe de especialistas, calculado de acordo com os percentuais individuais.
              </p>
            </div>

            {/* Card 3: Lucro Retido pelo Estabelecimento */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
              <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider block">
                Margem Líquida Retida no Studio
              </span>
              <span className="text-3xl font-black text-indigo-700 font-mono block">
                {formatCurrency(revenueMetrics.netProfit)}
              </span>
              <p className="text-xs text-slate-500 leading-relaxed">
                Resultado operacional em caixa após dedução das comissões ({formatCurrency(revenueMetrics.totalCommissions)}) e taxas de maquininha ({formatCurrency(revenueMetrics.totalCardFees)}).
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ABA 5: HORÁRIOS DE PICO & RETENÇÃO DE CLIENTES                        */}
      {/* ===================================================================== */}
      {activeSubView === 'horarios_retencao' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Gráfico 1: Horários de Pico (08h às 20h) */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Concentração por Faixa Horária
                  </h4>
                  <p className="text-xs text-slate-400">
                    Descubra os horários de maior fluxo para planejar intervalos e reforço de equipe
                  </p>
                </div>
                <Clock className="w-4 h-4 text-slate-400" />
              </div>

              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={timeAndRetentionMetrics.hourlyData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="hora" stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="bg-slate-900 text-white p-2 rounded-xl text-xs space-y-1">
                            <span className="font-bold block">{d.hora}</span>
                            <span className="font-mono text-blue-400 block font-bold">
                              {d.atendimentos} atendimentos
                            </span>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="atendimentos" fill="#3b82f6" radius={[6, 6, 0, 0]} maxBarSize={22}>
                      {timeAndRetentionMetrics.hourlyData.map((entry, index) => {
                        const isHigh = entry.atendimentos >= 18;
                        return <Cell key={`hour-${index}`} fill={isHigh ? '#ef4444' : '#3b82f6'} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <span className="text-[11px] text-slate-400 block text-center mt-2">
                * Barras em destaque vermelho indicam horários com maior concorrência de agendamentos
              </span>
            </div>

            {/* Gráfico 2: Dias da Semana */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Ocupação por Dia da Semana
                  </h4>
                  <p className="text-xs text-slate-400">
                    Distribuição da procura entre Segunda e Domingo
                  </p>
                </div>
                <CalendarDays className="w-4 h-4 text-slate-400" />
              </div>

              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={timeAndRetentionMetrics.dayOfWeekData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="dia" stroke="#94a3b8" fontSize={11} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="bg-slate-900 text-white p-2 rounded-xl text-xs space-y-1">
                            <span className="font-bold block">{d.dia}</span>
                            <span className="font-mono text-emerald-400 block font-bold">
                              {d.atendimentos} agendamentos
                            </span>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="atendimentos" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={28}>
                      {timeAndRetentionMetrics.dayOfWeekData.map((_, index) => (
                        <Cell key={`dow-${index}`} fill={index >= 4 ? '#059669' : '#10b981'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <span className="text-[11px] text-slate-400 block text-center mt-2">
                * Sexta e Sábado concentram os maiores volumes de reservas
              </span>
            </div>
          </div>

          {/* Fidelização e Retenção de Clientes */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold text-emerald-600 uppercase tracking-wider">
                  Fidelização da Clientela
                </span>
                <h4 className="text-base font-extrabold text-slate-900 mt-0.5">
                  Taxa de Retenção & Clientes Recorrentes: {timeAndRetentionMetrics.retentionRate}%
                </h4>
                <p className="text-xs text-slate-500 mt-1 max-w-xl">
                  {timeAndRetentionMetrics.recurringCount} clientes já retornaram ao studio mais de uma vez, contra {timeAndRetentionMetrics.newCount} novos clientes cadastrados.
                </p>
              </div>

              <div className="flex items-center gap-6 shrink-0">
                <div className="text-center">
                  <span className="text-2xl font-black text-emerald-600 font-mono block">
                    {timeAndRetentionMetrics.recurringCount}
                  </span>
                  <span className="text-[11px] text-slate-500 font-semibold">Clientes Fieis</span>
                </div>
                <div className="w-px h-10 bg-slate-200" />
                <div className="text-center">
                  <span className="text-2xl font-black text-blue-600 font-mono block">
                    {timeAndRetentionMetrics.newCount}
                  </span>
                  <span className="text-[11px] text-slate-500 font-semibold">Novos Clientes</span>
                </div>
              </div>
            </div>

            <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden mt-4">
              <div
                className="bg-emerald-500 h-full rounded-full transition-all duration-700"
                style={{ width: `${timeAndRetentionMetrics.retentionRate}%` }}
              />
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                Quer analisar pontos acumulados, resgates de benefícios e ciclo de retorno por cliente?
              </span>
              <button
                type="button"
                onClick={() => setActiveSubView('fidelidade')}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
              >
                <Award className="w-3.5 h-3.5 text-amber-400" />
                <span>Abrir Painel Fidelidade</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ABA 6: CARTÃO FIDELIDADE & ANÁLISE DE RETORNO DE CLIENTES             */}
      {/* ===================================================================== */}
      {activeSubView === 'fidelidade' && (
        <LoyaltyAnalyticsReport
          clients={activeClients}
          appointments={activeAppointments}
          comandas={activeComandas}
          professionals={activeProfessionals}
          business={currentBusiness}
          startDate={startDate}
          endDate={endDate}
          dateRangeLabel={dateRangeLabel}
          selectedProId={effectiveProId}
          onNavigateToClients={() => setActiveTab('clientes')}
          onExportSuccess={(msg) => {
            setExportNotice(msg);
            setTimeout(() => setExportNotice(null), 4000);
          }}
        />
      )}
    </div>
  );
};
