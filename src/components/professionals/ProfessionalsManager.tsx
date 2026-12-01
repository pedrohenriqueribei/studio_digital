import React, { useState, useRef, useEffect } from 'react';
import {
  Users,
  Plus,
  Shield,
  Phone,
  Mail,
  Percent,
  Calendar,
  Clock,
  DollarSign,
  Edit2,
  Check,
  X,
  ExternalLink,
  Sparkles,
  Copy,
  Lock,
  Eye,
  EyeOff,
  Key,
  Star,
  Wallet,
  History,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PaymentMethodType, Professional, UserRole } from '../../types';
import { slugify } from '../../utils/slugify';
import { MaskedInput } from '../ui/MaskedInput';
import { maskPhone } from '../../utils/masks';
import { computeProfessionalCommissionBalances } from '../../utils/commissions';
import { toCents, fromCents } from '../../utils/money';
import { formatDateBR } from '../../utils/date';

export const ProfessionalsManager: React.FC = () => {
  const {
    activeProfessionals,
    activeComandas,
    activeAppointments,
    activeServices,
    activeCommissionPayouts,
    addProfessional,
    updateProfessional,
    settleProfessionalCommissions,
    currentBusiness,
    currentRole,
    switchRole,
    setActiveTab,
    navigateTo,
    setSettingsSubTab,
    setSelectedProfessionalForAvailabilityId,
  } = useApp();

  const [copiedProId, setCopiedProId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPro, setEditingPro] = useState<Professional | null>(null);
  const [viewMode, setViewMode] = useState<'equipe' | 'historico'>('equipe');
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [payoutModalPro, setPayoutModalPro] = useState<Professional | null>(null);
  const [selectedItemKeys, setSelectedItemKeys] = useState<string[]>([]);
  const [payoutMethod, setPayoutMethod] = useState<PaymentMethodType>('pix');
  const [payoutReference, setPayoutReference] = useState('');
  const [payoutNotes, setPayoutNotes] = useState('');
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [payoutSubmitting, setPayoutSubmitting] = useState(false);
  const [payoutSuccessMsg, setPayoutSuccessMsg] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const canManageTeam = currentRole !== 'profissional' && currentRole !== 'client';

  // Auto-foco imediato no campo Nome ao abrir a modal
  useEffect(() => {
    if (isModalOpen) {
      const timer = setTimeout(() => {
        nameInputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isModalOpen]);

  const commissionBalances = React.useMemo(() => {
    return computeProfessionalCommissionBalances(
      activeComandas,
      activeAppointments,
      activeServices,
      activeProfessionals
    );
  }, [activeComandas, activeAppointments, activeServices, activeProfessionals]);

  const totalPendingAllPros = React.useMemo(() => {
    return fromCents(
      Object.values(commissionBalances).reduce((acc, b) => acc + toCents(b.pendingAmount), 0)
    );
  }, [commissionBalances]);

  const totalPaidAllPros = React.useMemo(() => {
    return fromCents(
      Object.values(commissionBalances).reduce((acc, b) => acc + toCents(b.paidAmount), 0)
    );
  }, [commissionBalances]);

  const openPayoutModal = (pro: Professional) => {
    const summary = commissionBalances[pro.id];
    setPayoutModalPro(pro);
    setSelectedItemKeys(summary ? summary.pendingItems.map((it) => it.key) : []);
    setPayoutMethod('pix');
    setPayoutReference('');
    setPayoutNotes('');
    setPayoutError(null);
  };

  const selectedPayoutTotal = React.useMemo(() => {
    if (!payoutModalPro) return 0;
    const summary = commissionBalances[payoutModalPro.id];
    if (!summary) return 0;
    const set = new Set(selectedItemKeys);
    return fromCents(
      summary.pendingItems
        .filter((it) => set.has(it.key))
        .reduce((acc, it) => acc + toCents(it.commissionAmount), 0)
    );
  }, [payoutModalPro, commissionBalances, selectedItemKeys]);

  const handleConfirmPayout = async () => {
    if (!payoutModalPro || payoutSubmitting) return;
    if (selectedItemKeys.length === 0) {
      setPayoutError('Selecione ao menos um atendimento pendente para liquidar.');
      return;
    }
    setPayoutError(null);
    setPayoutSubmitting(true);
    try {
      const res = await settleProfessionalCommissions({
        professionalId: payoutModalPro.id,
        itemKeys: selectedItemKeys,
        paymentMethod: payoutMethod,
        reference: payoutReference.trim() || undefined,
        notes: payoutNotes.trim() || undefined,
      });
      if (!res.success) {
        setPayoutError(res.error || 'Falha ao registrar repasse de comissão.');
        return;
      }
      setPayoutSuccessMsg(
        `Repasse de R$ ${(res.payout?.totalAmount || selectedPayoutTotal).toLocaleString('pt-BR', {
          minimumFractionDigits: 2,
        })} pago para ${payoutModalPro.name}.`
      );
      setPayoutModalPro(null);
      setTimeout(() => setPayoutSuccessMsg(null), 5000);
    } finally {
      setPayoutSubmitting(false);
    }
  };

  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    role: 'profissional' as UserRole,
    avatar: '',
    specialties: '',
    commissionPercentage: 50,
    bio: '',
    workStart: '09:00',
    workEnd: '19:00',
  });

  const openAddModal = () => {
    setEditingPro(null);
    setShowPassword(false);
    setFormData({
      name: '',
      email: '',
      password: 'pro' + Math.floor(100 + Math.random() * 900),
      phone: '',
      role: 'profissional',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&h=200&fit=crop&crop=face',
      specialties: 'Atendimento, Especialista',
      commissionPercentage: 50,
      bio: '',
      workStart: '09:00',
      workEnd: '19:00',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (pro: Professional) => {
    setEditingPro(pro);
    setShowPassword(false);
    setFormData({
      name: pro.name,
      email: pro.email,
      password: pro.password || 'pro123',
      phone: pro.phone,
      role: pro.role,
      avatar: pro.avatar,
      specialties: pro.specialties.join(', '),
      commissionPercentage: pro.commissionPercentage,
      bio: pro.bio || '',
      workStart: pro.workHours.start,
      workEnd: pro.workHours.end,
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) return;

    const specs = formData.specialties
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (editingPro) {
      updateProfessional({
        ...editingPro,
        name: formData.name,
        email: formData.email,
        password: formData.password || 'pro123',
        phone: formData.phone,
        role: formData.role,
        avatar: formData.avatar || editingPro.avatar,
        specialties: specs.length > 0 ? specs : ['Especialista'],
        commissionPercentage: formData.commissionPercentage,
        bio: formData.bio,
        workHours: {
          start: formData.workStart,
          end: formData.workEnd,
          daysOfWeek: [1, 2, 3, 4, 5, 6],
        },
      });
    } else {
      if (!currentBusiness) {
        setBannerError('Selecione um estabelecimento antes de cadastrar profissionais.');
        return;
      }
      addProfessional({
        businessId: currentBusiness.id,
        name: formData.name,
        email: formData.email,
        password: formData.password || 'pro123',
        phone: formData.phone,
        role: formData.role,
        avatar:
          formData.avatar ||
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&h=200&fit=crop&crop=face',
        specialties: specs.length > 0 ? specs : ['Especialista'],
        commissionPercentage: formData.commissionPercentage,
        bio: formData.bio,
        active: true,
        workHours: {
          start: formData.workStart,
          end: formData.workEnd,
          daysOfWeek: [1, 2, 3, 4, 5, 6],
        },
      });
    }
    setIsModalOpen(false);
  };

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case 'superadmin':
        return { label: 'Super Admin Master', bg: 'bg-amber-50 text-amber-900 border-amber-300' };
      case 'ceo':
        return { label: 'CEO / Proprietário', bg: 'bg-purple-50 text-purple-700 border-purple-200' };
      case 'gerente':
        return { label: 'Gerente', bg: 'bg-blue-50 text-blue-700 border-blue-200' };
      case 'profissional':
      default:
        return { label: 'Profissional', bg: 'bg-slate-100 text-slate-700 border-slate-200' };
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white px-5 py-4 sm:px-6 sm:py-4.5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900">
              Equipe, Escalas &amp; Repasse de Comissões
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200/60 font-mono">
              {activeProfessionals.length} {activeProfessionals.length === 1 ? 'membro' : 'membros'}
            </span>
          </div>
          <p className="text-xs text-slate-500 font-normal">
            Pendentes a repassar:{' '}
            <strong className="font-mono text-amber-700">
              R$ {totalPendingAllPros.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </strong>{' '}
            · Já repassado:{' '}
            <strong className="font-mono text-emerald-700">
              R$ {totalPaidAllPros.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 bg-slate-100 rounded-xl text-xs font-semibold">
            <button
              onClick={() => setViewMode('equipe')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'equipe'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Equipe
            </button>
            <button
              onClick={() => setViewMode('historico')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'historico'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Repasses ({activeCommissionPayouts.length})</span>
            </button>
          </div>

          {canManageTeam && (
            <button
              onClick={openAddModal}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-medium shadow-xs transition-all active:scale-[0.98] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-slate-300" />
              <span>Cadastrar Profissional</span>
            </button>
          )}
        </div>
      </div>

      {bannerError && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{bannerError}</span>
        </div>
      )}

      {payoutSuccessMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{payoutSuccessMsg}</span>
        </div>
      )}

      {viewMode === 'historico' ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">
              Histórico Auditável de Repasses Realizados
            </h3>
            <p className="text-xs text-slate-500">
              Liquidações registradas por comanda fechada, evitando pagamentos em duplicidade
            </p>
          </div>
          {activeCommissionPayouts.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              <Wallet className="w-9 h-9 text-slate-300 mx-auto mb-2" />
              <p className="font-semibold text-slate-700">Nenhum repasse liquidado ainda</p>
              <p className="mt-1">
                Quando você baixar comissões pendentes na aba Equipe, o recibo aparecerá aqui.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeCommissionPayouts.map((pay) => (
                <div
                  key={pay.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900">{pay.professionalName}</span>
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase">
                        {pay.paymentMethod}
                      </span>
                      <span className="text-[11px] text-slate-500 font-mono">
                        {pay.itemsCount} {pay.itemsCount === 1 ? 'item' : 'itens'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Pago em {formatDateBR(pay.paidAt)} ({pay.paidAt})
                      {pay.paidByName ? ` · Por ${pay.paidByName}` : ''}
                      {pay.reference ? ` · Ref.: ${pay.reference}` : ''}
                    </p>
                    {pay.notes && <p className="text-[11px] text-slate-400 italic">{pay.notes}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-extrabold font-mono tabular-nums text-emerald-700 block">
                      R$ {pay.totalAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">#{pay.id.replace('pay_', '')}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
      {/* Roster Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {activeProfessionals.map((pro) => {
          const roleBadge = getRoleBadge(pro.role);
          const balance = commissionBalances[pro.id] || {
            pendingAmount: 0,
            paidAmount: 0,
            totalEarned: 0,
            forecastAmount: 0,
            pendingCount: 0,
            paidCount: 0,
            pendingItems: [],
            paidItems: [],
          };

          return (
            <div
              key={pro.id}
              className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 flex flex-col justify-between hover:border-slate-300 transition-all"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={pro.avatar}
                      alt={pro.name}
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200 shadow-2xs"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 leading-snug">
                        {pro.name}
                      </h4>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${roleBadge.bg}`}
                        >
                          {roleBadge.label}
                        </span>
                        {pro.averageRating !== undefined && (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900 font-bold">
                            <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                            <span>{pro.averageRating.toFixed(1)}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {currentRole !== 'profissional' && (
                    <button
                      onClick={() => openEditModal(pro)}
                      className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                      title="Editar profissional"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Specialties */}
                <div className="flex flex-wrap gap-1 mb-3">
                  {pro.specialties.map((spec, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md font-medium"
                    >
                      {spec}
                    </span>
                  ))}
                </div>

                {/* Contact info */}
                <div className="space-y-1 text-xs text-slate-500 mb-4">
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-mono">{maskPhone(pro.phone) || 'Sem telefone'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span className="truncate">{pro.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      Jornada: {pro.workHours.start} às {pro.workHours.end} (Seg-Sáb)
                    </span>
                  </div>
                </div>
              </div>

              {/* Commission and Performance Footer */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Comissão Padrão:</span>
                  <span className="font-bold text-slate-900 font-mono tabular-nums">
                    {pro.commissionPercentage}%
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 bg-slate-50 p-2 rounded-lg border border-slate-100 text-[11px]">
                  <div>
                    <span className="text-slate-400 block text-[10px]">A Pagar</span>
                    <span className="font-extrabold text-amber-700 font-mono tabular-nums">
                      R$ {balance.pendingAmount.toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Já Pago</span>
                    <span className="font-extrabold text-emerald-700 font-mono tabular-nums">
                      R$ {balance.paidAmount.toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Previsto</span>
                    <span className="font-bold text-slate-600 font-mono tabular-nums">
                      R$ {balance.forecastAmount.toFixed(2)}
                    </span>
                  </div>
                </div>

                {canManageTeam && balance.pendingAmount > 0 && (
                  <button
                    onClick={() => openPayoutModal(pro)}
                    className="w-full py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>
                      Pagar Comissões ({balance.pendingCount}{' '}
                      {balance.pendingCount === 1 ? 'item' : 'itens'})
                    </span>
                  </button>
                )}

                {/* Switch view to this professional button */}
                <button
                  onClick={() => {
                    switchRole('profissional', pro.id);
                    setActiveTab('agenda');
                  }}
                  className="w-full mt-2 py-1.5 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  <span>Ver Agenda Deste Profissional</span>
                </button>

                {/* Configure Availability button */}
                <button
                  onClick={() => {
                    setSelectedProfessionalForAvailabilityId(pro.id);
                    setSettingsSubTab('disponibilidade');
                    setActiveTab('configuracoes');
                  }}
                  className="w-full py-1.5 px-3 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  title={`Configurar período e disponibilidade de ${pro.name}`}
                >
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Configurar Disponibilidade</span>
                </button>

                {/* Public Profile Page Link & Share */}
                {(() => {
                  const pSlug = pro.slug || slugify(pro.name);
                  const isCopied = copiedProId === pro.id;

                  const handleCopy = (e: React.MouseEvent) => {
                    e.stopPropagation();
                    const url = `${window.location.origin}/p/${pSlug}`;
                    navigator.clipboard.writeText(url).then(() => {
                      setCopiedProId(pro.id);
                      setTimeout(() => setCopiedProId(null), 2500);
                    });
                  };

                  return (
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        onClick={() => navigateTo(`/p/${pSlug}`)}
                        className="flex-1 py-1.5 px-3 bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 border border-amber-300/70 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        title={`Acessar página de agendamento exclusiva de ${pro.name}`}
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                        <span className="truncate">Ver Perfil (/p/{pSlug})</span>
                      </button>

                      <button
                        onClick={handleCopy}
                        className="p-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
                        title="Copiar link exclusivo do profissional"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                        )}
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>
          );
        })}
      </div>

      {activeProfessionals.length === 0 && (
        <div className="bg-white p-12 text-center rounded-xl border border-slate-200">
          <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-800">Nenhum profissional cadastrado</p>
          <p className="text-xs text-slate-500 mt-1">
            Cadastre os membros da equipe para organizar escalas e agendas.
          </p>
        </div>
      )}
        </>
      )}

      {/* Commission Payout Settlement Modal */}
      {payoutModalPro && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Liquidar Repasse de Comissões</h3>
                <p className="text-xs text-slate-500">Profissional: {payoutModalPro.name}</p>
              </div>
              <button
                onClick={() => setPayoutModalPro(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              {payoutError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{payoutError}</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-slate-700">Comandas Fechadas Pendentes:</span>
                  <button
                    type="button"
                    onClick={() => {
                      const allKeys =
                        commissionBalances[payoutModalPro.id]?.pendingItems.map((i) => i.key) || [];
                      setSelectedItemKeys(selectedItemKeys.length === allKeys.length ? [] : allKeys);
                    }}
                    className="text-indigo-600 font-semibold hover:underline cursor-pointer"
                  >
                    {selectedItemKeys.length ===
                    (commissionBalances[payoutModalPro.id]?.pendingItems.length || 0)
                      ? 'Desmarcar todos'
                      : 'Selecionar todos'}
                  </button>
                </div>

                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-52 overflow-y-auto">
                  {(commissionBalances[payoutModalPro.id]?.pendingItems || []).map((entry) => {
                    const checked = selectedItemKeys.includes(entry.key);
                    return (
                      <label
                        key={entry.key}
                        className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedItemKeys((prev) => [...prev, entry.key]);
                              } else {
                                setSelectedItemKeys((prev) => prev.filter((k) => k !== entry.key));
                              }
                            }}
                            className="rounded border-slate-300 text-slate-900"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 truncate">
                              {entry.itemName} · {entry.clientName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {formatDateBR(entry.date)} · Base R$ {entry.netAmount.toFixed(2)} (
                              {entry.commissionPercentage.toFixed(0)}%)
                            </p>
                          </div>
                        </div>
                        <span className="font-mono font-bold text-slate-900 shrink-0">
                          R$ {entry.commissionAmount.toFixed(2)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Forma de Pagamento:
                  </label>
                  <select
                    value={payoutMethod}
                    onChange={(e) => setPayoutMethod(e.target.value as PaymentMethodType)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="pix">PIX Transferência</option>
                    <option value="dinheiro">Dinheiro (Caixa)</option>
                    <option value="cartao_debito">Débito / TED</option>
                    <option value="cartao_credito">Crédito / Outro</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Comprovante / Referência (opcional):
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: ID PIX / Recibo #12"
                    value={payoutReference}
                    onChange={(e) => setPayoutReference(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Observações (opcional):
                </label>
                <input
                  type="text"
                  placeholder="Ex: Fechamento semanal da equipe"
                  value={payoutNotes}
                  onChange={(e) => setPayoutNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
                <span className="font-semibold text-emerald-900">
                  Total do Repasse ({selectedItemKeys.length}{' '}
                  {selectedItemKeys.length === 1 ? 'item' : 'itens'}):
                </span>
                <span className="text-lg font-extrabold font-mono text-emerald-700">
                  R$ {selectedPayoutTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayoutModalPro(null)}
                className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={payoutSubmitting || selectedItemKeys.length === 0}
                onClick={handleConfirmPayout}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{payoutSubmitting ? 'Registrando...' : 'Confirmar Repasse'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Professional Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-lg border border-slate-200/80 w-full max-w-lg max-h-[92vh] flex flex-col my-auto overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between px-6 py-4.5 border-b border-slate-100 bg-white/95 backdrop-blur-xs shrink-0 sticky top-0 z-10">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
                  {editingPro ? 'Editar Profissional' : 'Cadastrar Membro da Equipe'}
                </h3>
                <p className="text-[11px] text-slate-500 font-normal">
                  {editingPro ? 'Atualize os dados e acessos do profissional' : 'Preencha os dados cadastrais e permissões de acesso'}
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="professionals-modal-form-container p-6 pb-8 space-y-4 overflow-y-auto flex-1 overscroll-contain [overscroll-behavior:contain]"
            >
              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1.5">
                  Nome Completo
                </label>
                <input
                  ref={nameInputRef}
                  type="text"
                  required
                  autoFocus
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ex: Dra. Mariana Ramos ou Diego Navalha"
                  className="w-full px-3.5 py-2 text-xs bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 transition-all text-slate-800 placeholder:text-slate-400"
                />
              </div>

              <MaskedInput
                maskType="phone"
                label="Telefone / WhatsApp"
                required
                value={formData.phone}
                leftIcon={<Phone className="w-3.5 h-3.5 text-slate-400" />}
                onValueChange={(cleanVal) => setFormData({ ...formData, phone: cleanVal })}
                helperText="Formatação dinâmica com DDD (fixo ou celular)"
              />

              {/* Credenciais de Acesso (Login Firebase Auth) */}
              <div className="p-4 bg-slate-50/70 border border-slate-200/70 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-amber-500" />
                    <span>Credenciais de Login (Firebase Auth)</span>
                  </span>
                  <span className="text-[10px] bg-slate-200/70 text-slate-700 font-mono px-2 py-0.5 rounded-md font-semibold">
                    RBAC: professional
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                      E-mail de Acesso
                    </label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="pro@studiodigital.com"
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 transition-all text-slate-800 placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                      Senha de Acesso (Firebase)
                    </label>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder="Mínimo 6 caracteres"
                        className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 transition-all font-mono text-slate-800 placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        title={showPassword ? 'Ocultar senha' : 'Ver senha'}
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <p className="text-[10px] text-slate-500 leading-relaxed">
                  Permite autenticar nativamente no portal e gerenciar sua agenda exclusiva.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600 block mb-1.5">
                    Perfil / Função no SaaS
                  </label>
                  <select
                    value={formData.role}
                    onChange={(e) =>
                      setFormData({ ...formData, role: e.target.value as UserRole })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 transition-all bg-white text-slate-800"
                  >
                    <option value="profissional">Profissional / Executor</option>
                    <option value="gerente">Gerente Operacional</option>
                    <option value="ceo">CEO / Sócio Proprietário</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 block mb-1.5">
                    Comissão Padrão (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={formData.commissionPercentage}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        commissionPercentage: Number(e.target.value),
                      })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 transition-all font-mono tabular-nums bg-white text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1.5">
                  Especialidades (separadas por vírgula)
                </label>
                <input
                  type="text"
                  value={formData.specialties}
                  onChange={(e) => setFormData({ ...formData, specialties: e.target.value })}
                  placeholder="Ex: Toxina Botulínica, Harmonização, Corte Fade, Mechas..."
                  className="w-full px-3.5 py-2 text-xs bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 transition-all text-slate-800 placeholder:text-slate-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600 block mb-1.5">
                    Início da Jornada
                  </label>
                  <input
                    type="time"
                    value={formData.workStart}
                    onChange={(e) => setFormData({ ...formData, workStart: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 transition-all font-mono tabular-nums bg-white text-slate-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 block mb-1.5">
                    Fim da Jornada
                  </label>
                  <input
                    type="time"
                    value={formData.workEnd}
                    onChange={(e) => setFormData({ ...formData, workEnd: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 transition-all font-mono tabular-nums bg-white text-slate-800"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3.5 border-t border-slate-100 sticky bottom-0 bg-white/95 backdrop-blur-md z-10 -mx-6 -mb-8 px-6 pb-6 mt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-xl text-xs font-medium transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-medium transition-all shadow-xs active:scale-[0.98] cursor-pointer flex items-center gap-1.5"
                >
                  <span>Salvar Profissional</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
