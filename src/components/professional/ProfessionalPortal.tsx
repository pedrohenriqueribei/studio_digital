import React, { useState, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  User,
  CheckCircle2,
  PlayCircle,
  AlertCircle,
  TrendingUp,
  DollarSign,
  Sparkles,
  ExternalLink,
  Copy,
  Check,
  Filter,
  Phone,
  Scissors,
  ChevronRight,
  Shield,
  Layers,
  Building2,
  CalendarDays,
  Star,
  Users,
  AlertTriangle,
  UserCheck,
  Wallet,
  History,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Appointment, AppointmentStatus } from '../../types';
import {
  addDaysToDate,
  formatDateBR,
  getCurrentMonthPrefix,
  getTodayDateString,
  toStudioDateString,
} from '../../utils/date';
import { slugify } from '../../utils/slugify';
import { ClientsManager } from '../clients/ClientsManager';
import { getClientTagConfig } from '../../utils/clientTags';
import {
  computeProfessionalCommissionBalances,
  computeProfessionalMonthMetrics,
  getComandaProfessionalSplit,
  resolveItemCommissionPercentage,
} from '../../utils/commissions';

export const ProfessionalPortal: React.FC = () => {
  const {
    currentBusiness,
    currentProfessional,
    activeAppointments,
    activeComandas,
    activeCommissionPayouts,
    activeProfessionals,
    updateAppointmentStatus,
    openNewAppointmentModal,
    navigateTo,
    activeServices,
    setSettingsSubTab,
    setSelectedProfessionalForAvailabilityId,
    setActiveTab,
    activeClients,
    currentPath,
  } = useApp();

  const isClientesPath = currentPath === '/app/profissional/clientes';
  const [proActiveTab, setProActiveTab] = useState<'agenda' | 'clientes'>(
    isClientesPath ? 'clientes' : 'agenda'
  );

  React.useEffect(() => {
    if (currentPath === '/app/profissional/clientes') {
      setProActiveTab('clientes');
    } else if (currentPath === '/app/profissional/agenda') {
      setProActiveTab('agenda');
    }
  }, [currentPath]);

  const [dateFilter, setDateFilter] = useState<'today' | 'tomorrow' | 'week' | 'all'>('today');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmCancelAppId, setConfirmCancelAppId] = useState<string | null>(null);
  const [showPayoutsDrawer, setShowPayoutsDrawer] = useState(false);

  const todayStr = getTodayDateString();
  const tomorrowStr = useMemo(() => addDaysToDate(todayStr, 1), [todayStr]);
  const weekEndStr = useMemo(() => addDaysToDate(todayStr, 6), [todayStr]);

  // Filter appointments for THIS professional only
  const myAppointments = useMemo(() => {
    if (!currentProfessional) return [];
    return activeAppointments
      .filter((app) => {
        if (app.professionalId !== currentProfessional.id) return false;
        const appDate = toStudioDateString(app.date);

        if (dateFilter === 'today' && appDate !== todayStr) return false;
        if (dateFilter === 'tomorrow' && appDate !== tomorrowStr) return false;
        if (dateFilter === 'week' && (appDate < todayStr || appDate > weekEndStr)) return false;

        if (statusFilter !== 'all' && app.status !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [activeAppointments, currentProfessional, dateFilter, statusFilter, todayStr, tomorrowStr, weekEndStr]);

  // Performance and Commission balances (Pending vs Paid vs Forecast)
  const stats = useMemo(() => {
    if (!currentProfessional) {
      return {
        totalAppointments: 0,
        completed: 0,
        grossRevenue: 0,
        myCommissions: 0,
        pendingAmount: 0,
        paidAmount: 0,
        forecastAmount: 0,
        pendingCount: 0,
        rate: 0,
      };
    }

    const currentMonthPrefix = getCurrentMonthPrefix();
    const proApps = activeAppointments.filter((a) => a.professionalId === currentProfessional.id);
    const monthApps = proApps.filter(
      (a) => toStudioDateString(a.date).startsWith(currentMonthPrefix) && a.status !== 'cancelado'
    );
    const completedApps = monthApps.filter(
      (a) => a.status === 'concluido' || a.paymentStatus === 'pago'
    );

    const monthMetrics = computeProfessionalMonthMetrics(
      currentProfessional.id,
      activeComandas,
      activeAppointments,
      activeServices,
      activeProfessionals,
      currentMonthPrefix
    );

    const allBalances = computeProfessionalCommissionBalances(
      activeComandas,
      activeAppointments,
      activeServices,
      activeProfessionals
    );
    const myBal = allBalances[currentProfessional.id];

    const effectiveRate =
      monthMetrics.grossRevenue > 0
        ? Math.round((monthMetrics.commissionEarnings / monthMetrics.grossRevenue) * 100)
        : currentProfessional.commissionPercentage || 40;

    return {
      totalAppointments: monthApps.length > 0 ? monthApps.length : proApps.length,
      completed: completedApps.length,
      grossRevenue: monthMetrics.grossRevenue,
      myCommissions: monthMetrics.commissionEarnings,
      pendingAmount: myBal?.pendingAmount || 0,
      paidAmount: myBal?.paidAmount || 0,
      forecastAmount: myBal?.forecastAmount || 0,
      pendingCount: myBal?.pendingCount || 0,
      rate: effectiveRate,
    };
  }, [activeAppointments, activeComandas, activeServices, activeProfessionals, currentProfessional]);

  const myPayouts = useMemo(() => {
    if (!currentProfessional) return [];
    return activeCommissionPayouts.filter((p) => p.professionalId === currentProfessional.id);
  }, [activeCommissionPayouts, currentProfessional]);

  const proSlug = currentProfessional?.slug || (currentProfessional ? slugify(currentProfessional.name) : '');
  const publicBookingUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/p/${proSlug}`
    : `/p/${proSlug}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(publicBookingUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const getStatusBadge = (status: AppointmentStatus) => {
    switch (status) {
      case 'confirmado':
        return {
          bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          label: 'Confirmado',
          icon: CheckCircle2,
        };
      case 'em_atendimento':
        return {
          bg: 'bg-blue-50 text-blue-700 border-blue-200 animate-pulse',
          label: 'Em Atendimento',
          icon: PlayCircle,
        };
      case 'concluido':
        return {
          bg: 'bg-slate-100 text-slate-700 border-slate-200',
          label: 'Concluído',
          icon: Check,
        };
      case 'cancelado':
        return {
          bg: 'bg-rose-50 text-rose-700 border-rose-200',
          label: 'Cancelado',
          icon: AlertCircle,
        };
      default:
        return {
          bg: 'bg-amber-50 text-amber-700 border-amber-200',
          label: 'Agendado',
          icon: Clock,
        };
    }
  };

  if (!currentProfessional) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-md mx-auto my-12">
        <AlertCircle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
        <h3 className="text-base font-bold text-slate-900 mb-1">
          Nenhum Profissional Selecionado
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Não foi possível identificar o perfil de especialista vinculado ao seu usuário neste studio.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner: Professional Identity & Scope */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <img
            src={currentProfessional.avatar}
            alt={currentProfessional.name}
            className="w-16 h-16 rounded-2xl object-cover border-2 border-indigo-600 shadow-sm shrink-0"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                Perfil: Profissional / Especialista
              </span>
              <span className="text-[11px] text-slate-400 font-mono">
                {currentBusiness?.tradeName}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Olá, {currentProfessional.name}!
              </h1>
              {currentProfessional.averageRating !== undefined && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  <span>{currentProfessional.averageRating.toFixed(1)}</span>
                  <span className="text-[10px] text-amber-700/80 font-normal">
                    ({currentProfessional.totalReviews || 1} {currentProfessional.totalReviews === 1 ? 'avaliação' : 'avaliações'})
                  </span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
              <span>{currentProfessional.specialties.join(' · ')}</span>
              <span>·</span>
              <span>Horário: {currentProfessional.workHours.start} às {currentProfessional.workHours.end}</span>
            </p>
          </div>
        </div>

        {/* Public Booking Link Card */}
        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs flex flex-col gap-2 shrink-0 md:max-w-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-700 flex items-center gap-1.5 text-[11px]">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Sua Página de Agendamento:</span>
            </span>
            <button
              onClick={() => navigateTo(`/p/${proSlug}`)}
              className="text-[11px] text-indigo-600 font-bold hover:underline inline-flex items-center gap-1"
            >
              <span>Abrir</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
          <div className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-[10px] text-slate-600 truncate">
            <span className="truncate">/p/{proSlug}</span>
            <button
              onClick={handleCopyLink}
              className="p-1 hover:text-indigo-600 text-slate-400 shrink-0 cursor-pointer ml-auto"
              title="Copiar link público"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedProfessionalForAvailabilityId(currentProfessional.id);
              setSettingsSubTab('disponibilidade');
              setActiveTab('configuracoes');
            }}
            className="w-full py-1.5 px-2.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 border border-amber-300/80 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            title="Definir turnos, semanas e períodos de atendimento flexíveis"
          >
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>Minhas Escalas &amp; Disponibilidade</span>
          </button>
        </div>
      </div>

      {/* Sub-Navigation Switcher: Minha Agenda vs Meus Clientes */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        <button
          onClick={() => {
            setProActiveTab('agenda');
            navigateTo('/app/profissional/agenda');
          }}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            proActiveTab === 'agenda'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <CalendarIcon className="w-4 h-4" />
          <span>Minha Agenda de Atendimentos</span>
          {myAppointments.length > 0 && (
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                proActiveTab === 'agenda' ? 'bg-slate-800 text-amber-300' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {myAppointments.length}
            </span>
          )}
        </button>

        <button
          onClick={() => {
            setProActiveTab('clientes');
            navigateTo('/app/profissional/clientes');
          }}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            proActiveTab === 'clientes'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <UserCheck className="w-4 h-4 text-emerald-500" />
          <span>Gestão &amp; Ficha de Clientes (CRM)</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
              proActiveTab === 'clientes' ? 'bg-slate-800 text-amber-300' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {activeClients.length}
          </span>
        </button>
      </div>

      {/* RENDER VIEW ACCORDING TO PRO ACTIVETAB */}
      {proActiveTab === 'clientes' ? (
        <ClientsManager isProfessionalView={true} />
      ) : (
        <>
          {/* KPI Cards: Commission & Performance */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Saldo a Receber</span>
                <Wallet className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-extrabold text-amber-700 font-mono tabular-nums">
                R$ {stats.pendingAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mt-1">
                <span>
                  {stats.pendingCount} {stats.pendingCount === 1 ? 'item' : 'itens'} · Previsão R${' '}
                  {stats.forecastAmount.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Comissões no Mês / Recebido</span>
                <DollarSign className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums">
                R$ {stats.myCommissions.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              <div className="flex items-center justify-between text-[11px] text-emerald-700 font-semibold mt-1">
                <span>Já repassado: R$ {stats.paidAmount.toFixed(2)} ({stats.rate}%)</span>
                {myPayouts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPayoutsDrawer((v) => !v)}
                    className="underline text-indigo-600 cursor-pointer"
                  >
                    {showPayoutsDrawer ? 'Ocultar' : 'Extrato'}
                  </button>
                )}
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Faturamento Gerado</span>
                <TrendingUp className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums">
                R$ {stats.grossRevenue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[11px] text-slate-500">
                Sua fatia líquida em comandas fechadas ({stats.completed} concluídos)
              </span>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Agendamentos para Hoje</span>
                <CalendarDays className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums">
                {
                  activeAppointments.filter(
                    (a) =>
                      a.professionalId === currentProfessional.id &&
                      toStudioDateString(a.date) === todayStr
                  ).length
                }
              </p>
              <span className="text-[11px] text-slate-500">Na sua agenda pessoal</span>
            </div>
          </div>

          {showPayoutsDrawer && myPayouts.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <History className="w-4 h-4 text-emerald-600" />
                  <span>Meus Repasses Recebidos ({myPayouts.length})</span>
                </div>
                <button
                  onClick={() => setShowPayoutsDrawer(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Fechar
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {myPayouts.map((pay) => (
                  <div
                    key={pay.id}
                    className="px-5 py-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-800 block">
                        Repasse via {pay.paymentMethod.toUpperCase()} ({pay.itemsCount}{' '}
                        {pay.itemsCount === 1 ? 'item' : 'itens'})
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {formatDateBR(pay.paidAt)}
                        {pay.reference ? ` · Ref.: ${pay.reference}` : ''}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-emerald-700">
                      R$ {pay.totalAmount.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Main Agenda Section for this Specialist */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            {/* Toolbar & Filters */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/50">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Minha Agenda de Atendimentos
                </h2>
                <p className="text-xs text-slate-500">
                  Gerencie seus clientes e atualize o status conforme for atendendo
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Date filter pills */}
                <div className="flex items-center p-1 bg-slate-100 rounded-lg text-xs font-semibold">
                  <button
                    onClick={() => setDateFilter('today')}
                    className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                      dateFilter === 'today' ? 'bg-white text-slate-900 shadow-2xs font-bold' : 'text-slate-600'
                    }`}
                  >
                    Hoje
                  </button>
                  <button
                    onClick={() => setDateFilter('tomorrow')}
                    className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                      dateFilter === 'tomorrow' ? 'bg-white text-slate-900 shadow-2xs font-bold' : 'text-slate-600'
                    }`}
                  >
                    Amanhã
                  </button>
                  <button
                    onClick={() => setDateFilter('all')}
                    className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                      dateFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs font-bold' : 'text-slate-600'
                    }`}
                  >
                    Todos
                  </button>
                </div>

                {/* Status filter dropdown */}
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="all">Todos os Status</option>
                  <option value="agendado">Agendados</option>
                  <option value="confirmado">Confirmados</option>
                  <option value="em_atendimento">Em Atendimento</option>
                  <option value="concluido">Concluídos</option>
                  <option value="cancelado">Cancelados</option>
                </select>

                <button
                  onClick={() => {
                    setProActiveTab('clientes');
                    navigateTo('/app/profissional/clientes');
                  }}
                  className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Base de Clientes</span>
                </button>

                <button
                  onClick={() => openNewAppointmentModal({ professionalId: currentProfessional.id })}
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  + Novo Encaixe
                </button>
              </div>
            </div>

            {/* Appointment Cards / Table */}
            <div className="divide-y divide-slate-100">
              {myAppointments.map((app) => {
                const badge = getStatusBadge(app.status);
                const BadgeIcon = badge.icon;
                const matchedClient = activeClients.find(
                  (c) =>
                    c.id === app.clientId ||
                    (app.clientPhone && c.phone.replace(/\D/g, '') === app.clientPhone.replace(/\D/g, '')) ||
                    c.name.toLowerCase() === app.clientName.toLowerCase()
                );
                const hasAllergies = matchedClient?.preferences?.allergies && matchedClient.preferences.allergies.length > 0;
                const linkedComanda = activeComandas.find(
                  (c) =>
                    c.status !== 'cancelada' &&
                    (c.id === app.comandaId ||
                      c.appointmentId === app.id ||
                      c.appointmentIds?.includes(app.id) ||
                      c.items?.some((it) => it.appointmentId === app.id))
                );
                const srv = activeServices.find((s) => s.id === app.serviceId);
                let appCommissionRate = srv?.commissionPercentage ?? currentProfessional.commissionPercentage ?? 40;
                let appCommissionAmount = ((app.price || 0) * appCommissionRate) / 100;

                if (linkedComanda) {
                  if (linkedComanda.status === 'fechada') {
                    const split = getComandaProfessionalSplit(linkedComanda, activeServices, activeProfessionals);
                    const matchedBd = split.itemsBreakdown.find(
                      (bd) => bd.item.appointmentId === app.id && bd.professionalId === currentProfessional.id
                    );
                    if (matchedBd) {
                      appCommissionRate = matchedBd.commissionPercentage;
                      appCommissionAmount = matchedBd.commissionAmount;
                    }
                  } else {
                    const openItem = linkedComanda.items?.find(
                      (it) => it.appointmentId === app.id && it.professionalId === currentProfessional.id
                    );
                    if (openItem) {
                      appCommissionRate = resolveItemCommissionPercentage(
                        openItem,
                        activeServices,
                        activeProfessionals,
                        currentProfessional.id
                      );
                      appCommissionAmount =
                        ((openItem.price || 0) * (openItem.quantity || 1) * appCommissionRate) / 100;
                    }
                  }
                }

                const isUnifiedMultiStep = (app.groupTotalServices ?? 1) > 1;

                return (
                  <div
                    key={app.id}
                    className={`p-4 sm:p-5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      hasAllergies ? 'bg-rose-50/20' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      {/* Time Badge */}
                      <div className="p-2.5 rounded-xl bg-slate-100 text-slate-800 font-mono text-center shrink-0 min-w-[70px]">
                        <span className="text-xs font-bold block">{app.startTime}</span>
                        <span className="text-[10px] text-slate-500 block">até {app.endTime}</span>
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm truncate">
                            {app.clientName}
                          </span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.bg}`}>
                            <BadgeIcon className="w-3 h-3" />
                            <span>{badge.label}</span>
                          </span>
                          {isUnifiedMultiStep && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                              <Layers className="w-2.5 h-2.5" />
                              <span>
                                Etapa {app.groupServiceIndex || 1}/{app.groupTotalServices} · Comanda unificada
                              </span>
                            </span>
                          )}

                          {/* Client Segmentation Tags */}
                          {matchedClient?.tags && matchedClient.tags.length > 0 && (
                            <div className="inline-flex items-center gap-1 flex-wrap">
                              {matchedClient.tags.map((t) => {
                                const config = getClientTagConfig(t);
                                const TagIcon = config.icon;
                                return (
                                  <span
                                    key={t}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] border shadow-2xs font-bold ${config.badgeClass}`}
                                    title={config.description}
                                  >
                                    <TagIcon className="w-2.5 h-2.5" />
                                    <span>{config.label}</span>
                                  </span>
                                );
                              })}
                            </div>
                          )}

                          {/* Allergy Warning Badge directly in Agenda */}
                          {hasAllergies && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-bold"
                              title={`Alergias registradas: ${matchedClient!.preferences!.allergies!.join(', ')}`}
                            >
                              <AlertTriangle className="w-3 h-3 text-rose-600 fill-rose-600" />
                              <span>⚠️ Alergia: {matchedClient!.preferences!.allergies!.join(', ')}</span>
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          <span className="flex items-center gap-1 font-medium text-indigo-700">
                            <Scissors className="w-3.5 h-3.5 text-indigo-500" />
                            <span>{app.serviceName}</span>
                          </span>
                          <span>·</span>
                          <span className="text-slate-500">{app.date}</span>
                          {app.clientPhone && (
                            <>
                              <span>·</span>
                              <span className="text-slate-500 flex items-center gap-1">
                                <Phone className="w-3 h-3 text-slate-400" />
                                <span>{app.clientPhone}</span>
                              </span>
                            </>
                          )}
                        </div>

                        {/* Preferred Cut & Colors Tags if registered */}
                        {matchedClient?.preferences && (
                          <div className="flex items-center gap-2 flex-wrap pt-0.5 text-[10px]">
                            {matchedClient.preferences.cutTypes && matchedClient.preferences.cutTypes.length > 0 && (
                              <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded font-semibold">
                                Corte: {matchedClient.preferences.cutTypes.slice(0, 2).join(', ')}
                              </span>
                            )}
                            {matchedClient.preferences.preferredColors && matchedClient.preferences.preferredColors.length > 0 && (
                              <span className="px-1.5 py-0.5 bg-purple-50 text-purple-700 border border-purple-200 rounded font-semibold">
                                Cor: {matchedClient.preferences.preferredColors.slice(0, 2).join(', ')}
                              </span>
                            )}
                          </div>
                        )}

                        {app.rating && (
                          <div className="flex items-center gap-1.5 pt-1 text-[11px] text-amber-700">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200/80 font-bold">
                              <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                              <span>{app.rating}.0</span>
                            </span>
                            {app.reviewComment && (
                              <span className="text-slate-600 italic truncate max-w-xs">
                                — "{app.reviewComment}"
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Status action buttons */}
                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      <div className="text-right mr-2 hidden sm:block">
                        <span className="text-xs font-bold text-slate-900 font-mono block">
                          R$ {app.price.toFixed(2)}
                        </span>
                        <span className="text-[10px] text-emerald-600 font-medium font-mono">
                          Sua comissão ({appCommissionRate}%): R$ {appCommissionAmount.toFixed(2)}
                        </span>
                      </div>

                      {/* Quick Client CRM Link */}
                      <button
                        onClick={() => {
                          setProActiveTab('clientes');
                          navigateTo('/app/profissional/clientes');
                        }}
                        className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1"
                        title="Ver ficha completa, notas e preferências deste cliente"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                        <span className="hidden md:inline">Ficha do Cliente</span>
                      </button>

                      {app.status === 'agendado' && (
                        <button
                          onClick={() => updateAppointmentStatus(app.id, 'confirmado')}
                          className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                        >
                          Confirmar
                        </button>
                      )}

                      {app.status === 'confirmado' && (
                        <button
                          onClick={() => updateAppointmentStatus(app.id, 'em_atendimento')}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer flex items-center gap-1"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          <span>Iniciar Atendimento</span>
                        </button>
                      )}

                      {app.status === 'em_atendimento' && (
                        <button
                          onClick={() => updateAppointmentStatus(app.id, 'concluido')}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Concluir</span>
                        </button>
                      )}

                      {app.status !== 'cancelado' && app.status !== 'concluido' && (
                        <button
                          onClick={() => setConfirmCancelAppId(app.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          title="Cancelar agendamento"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {myAppointments.length === 0 && (
                <div className="p-12 text-center text-xs text-slate-400">
                  <CalendarIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="font-semibold text-slate-700">Nenhum agendamento encontrado para este filtro.</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Compartilhe o link do seu perfil público ({publicBookingUrl}) para receber agendamentos online!
                  </p>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Inline Cancel Confirmation Modal */}
      {confirmCancelAppId && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-rose-100 rounded-xl text-rose-700">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">Cancelar Agendamento?</h4>
                <p className="text-xs text-slate-500">
                  Esta ação libera o horário e cancela a comanda aberta vinculada.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmCancelAppId(null)}
                className="px-3.5 py-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Manter
              </button>
              <button
                type="button"
                onClick={() => {
                  updateAppointmentStatus(
                    confirmCancelAppId,
                    'cancelado',
                    'Cancelado pelo profissional responsável'
                  );
                  setConfirmCancelAppId(null);
                }}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Confirmar Cancelamento
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
