import { Appointment, Comanda, ComandaItem, Professional, Service } from '../types';
import { getCurrentMonthPrefix, toStudioDateString } from './date';
import { calcPercentCents, distributeProportionalCents, fromCents, toCents } from './money';

export interface ComandaItemBreakdown {
  item: ComandaItem;
  professionalId: string;
  professionalName: string;
  grossAmount: number;
  netAmount: number;
  commissionPercentage: number;
  commissionAmount: number;
}

export interface ProfessionalSplitSummary {
  professionalId: string;
  professionalName: string;
  itemsCount: number;
  grossRevenue: number;
  netRevenue: number;
  commissionAmount: number;
  effectiveCommissionRate: number;
  items: ComandaItemBreakdown[];
}

export interface ComandaSplitResult {
  itemsBreakdown: ComandaItemBreakdown[];
  byProfessional: ProfessionalSplitSummary[];
  totalRevenue: number;
  totalCommissions: number;
  studioNetRevenue: number;
}

export interface CommissionBalanceEntry {
  key: string; // `${comandaId}::${itemId}`
  comandaId: string;
  itemId: string;
  itemName: string;
  clientName: string;
  date: string; // YYYY-MM-DD (America/Sao_Paulo)
  grossAmount: number;
  netAmount: number;
  commissionPercentage: number;
  commissionAmount: number;
  payoutStatus: 'pendente' | 'pago';
  payoutId?: string;
  payoutAt?: string;
}

export interface ProfessionalCommissionSummary {
  professionalId: string;
  pendingAmount: number;
  paidAmount: number;
  totalEarned: number;
  forecastAmount: number;
  pendingCount: number;
  paidCount: number;
  pendingItems: CommissionBalanceEntry[];
  paidItems: CommissionBalanceEntry[];
}

/**
 * Resolve o percentual de comissão aplicável a um item da comanda.
 * Prioridade:
 * 1. Percentual explicitamente gravado no item (item.commissionPercentage)
 * 2. Percentual configurado no serviço (service.commissionPercentage)
 * 3. Percentual padrão do profissional executor (professional.commissionPercentage)
 * 4. Para produtos sem profissional atribuído, 0%
 */
export function resolveItemCommissionPercentage(
  item: ComandaItem,
  services: Service[],
  professionals: Professional[],
  fallbackProId?: string
): number {
  if (typeof item.commissionPercentage === 'number' && !Number.isNaN(item.commissionPercentage)) {
    return Math.max(0, Math.min(100, item.commissionPercentage));
  }

  const targetProId = item.professionalId || fallbackProId;

  if (item.type === 'produto' && !item.professionalId) {
    return 0;
  }

  if (item.serviceId) {
    const srv = services.find((s) => s.id === item.serviceId);
    if (srv && typeof srv.commissionPercentage === 'number') {
      return Math.max(0, Math.min(100, srv.commissionPercentage));
    }
  } else if (item.type === 'servico') {
    const srvByName = services.find(
      (s) => s.name.trim().toLowerCase() === item.name.trim().toLowerCase()
    );
    if (srvByName && typeof srvByName.commissionPercentage === 'number') {
      return Math.max(0, Math.min(100, srvByName.commissionPercentage));
    }
  }

  if (targetProId) {
    const pro = professionals.find((p) => p.id === targetProId);
    if (pro && typeof pro.commissionPercentage === 'number') {
      return Math.max(0, Math.min(100, pro.commissionPercentage));
    }
  }

  return item.type === 'servico' ? 40 : 0;
}

/**
 * Retorna se determinado profissional participa de uma comanda (seja como titular ou em qualquer item).
 */
export function comandaInvolvesProfessional(comanda: Comanda, professionalId: string): boolean {
  if (!professionalId) return false;
  if (comanda.professionalId === professionalId) return true;
  if (comanda.professionalIds && comanda.professionalIds.includes(professionalId)) return true;
  return (comanda.items || []).some((it) => it.professionalId === professionalId);
}

/**
 * Retorna a lista de IDs distintos de profissionais envolvidos nos itens da comanda.
 */
export function getComandaProfessionalIds(comanda: Comanda): string[] {
  const set = new Set<string>();
  (comanda.items || []).forEach((it) => {
    if (it.professionalId) set.add(it.professionalId);
  });
  if (set.size === 0 && comanda.professionalId) {
    set.add(comanda.professionalId);
  }
  return Array.from(set);
}

/**
 * Formata uma legenda legível com os nomes dos profissionais envolvidos na comanda.
 */
export function getComandaProfessionalsLabel(
  comanda: Comanda,
  professionals: Professional[] = []
): string {
  const namesSet = new Set<string>();
  (comanda.items || []).forEach((it) => {
    if (it.professionalName) {
      namesSet.add(it.professionalName);
    } else if (it.professionalId) {
      const pro = professionals.find((p) => p.id === it.professionalId);
      if (pro) namesSet.add(pro.name);
    }
  });

  if (namesSet.size === 0) {
    return comanda.professionalName || 'Profissional';
  }
  return Array.from(namesSet).join(' + ');
}

/**
 * Calcula a base líquida em centavos (subtotal - desconto, desconsiderando acréscimos financeiros)
 * para rateio exato entre os itens da comanda.
 */
export function getComandaNetForSplitCents(comanda: Comanda): number {
  const itemsGrossCents = (comanda.items || []).reduce(
    (acc, it) => acc + toCents(it.price) * Math.max(1, it.quantity || 1),
    0
  );
  const subtotalCents = comanda.subtotal > 0 ? toCents(comanda.subtotal) : itemsGrossCents;
  const discountCents = Math.min(subtotalCents, Math.max(0, toCents(comanda.discount || 0)));
  return Math.max(0, subtotalCents - discountCents);
}

/**
 * Calcula o fator proporcional líquido da comanda após descontos.
 */
export function getComandaEffectiveFactor(comanda: Comanda): number {
  const itemsGrossCents = (comanda.items || []).reduce(
    (acc, it) => acc + toCents(it.price) * Math.max(1, it.quantity || 1),
    0
  );
  const subtotalCents = comanda.subtotal > 0 ? toCents(comanda.subtotal) : itemsGrossCents;
  if (subtotalCents <= 0) return 1;
  const netCents = getComandaNetForSplitCents(comanda);
  return Math.max(0, netCents / subtotalCents);
}

/**
 * Calcula o rateio completo da comanda em centavos inteiros: por item, por profissional,
 * total de comissões e receita líquida do estabelecimento.
 * Respeita snapshots gravados em comandas já fechadas.
 */
export function getComandaProfessionalSplit(
  comanda: Comanda,
  services: Service[],
  professionals: Professional[]
): ComandaSplitResult {
  const items = comanda.items || [];
  const grossWeightsCents = items.map(
    (item) => toCents(item.price) * Math.max(1, item.quantity || 1)
  );
  const netBaseCents = getComandaNetForSplitCents(comanda);
  const distributedNetCents = distributeProportionalCents(netBaseCents, grossWeightsCents);

  const itemsBreakdown: ComandaItemBreakdown[] = items.map((item, idx) => {
    const hasExplicitPro = Boolean(item.professionalId);
    const fallbackProId = item.type === 'servico' ? comanda.professionalId : '';
    const resolvedProId = hasExplicitPro ? item.professionalId! : fallbackProId || '__studio__';

    let resolvedProName = 'Estabelecimento (Venda Balcão)';
    if (resolvedProId !== '__studio__') {
      const pro = professionals.find((p) => p.id === resolvedProId);
      resolvedProName =
        item.professionalName || pro?.name || comanda.professionalName || 'Profissional';
    }

    const grossCents = grossWeightsCents[idx];
    const useSnapshot =
      comanda.status === 'fechada' && typeof item.netAmount === 'number';
    const netCents = useSnapshot ? toCents(item.netAmount) : distributedNetCents[idx];

    const commissionPercentage =
      resolvedProId === '__studio__'
        ? 0
        : resolveItemCommissionPercentage(item, services, professionals, comanda.professionalId);

    const commissionCents =
      comanda.status === 'fechada' && typeof item.commissionValue === 'number'
        ? toCents(item.commissionValue)
        : calcPercentCents(netCents, commissionPercentage);

    return {
      item,
      professionalId: resolvedProId,
      professionalName: resolvedProName,
      grossAmount: fromCents(grossCents),
      netAmount: fromCents(netCents),
      commissionPercentage,
      commissionAmount: fromCents(commissionCents),
    };
  });

  const proAccumulator = new Map<
    string,
    {
      professionalId: string;
      professionalName: string;
      itemsCount: number;
      grossCents: number;
      netCents: number;
      commissionCents: number;
      items: ComandaItemBreakdown[];
    }
  >();

  itemsBreakdown.forEach((bd) => {
    const qty = Math.max(1, bd.item.quantity || 1);
    const existing = proAccumulator.get(bd.professionalId);
    if (existing) {
      existing.itemsCount += qty;
      existing.grossCents += toCents(bd.grossAmount);
      existing.netCents += toCents(bd.netAmount);
      existing.commissionCents += toCents(bd.commissionAmount);
      existing.items.push(bd);
    } else {
      proAccumulator.set(bd.professionalId, {
        professionalId: bd.professionalId,
        professionalName: bd.professionalName,
        itemsCount: qty,
        grossCents: toCents(bd.grossAmount),
        netCents: toCents(bd.netAmount),
        commissionCents: toCents(bd.commissionAmount),
        items: [bd],
      });
    }
  });

  const byProfessional: ProfessionalSplitSummary[] = Array.from(proAccumulator.values())
    .map((acc) => {
      const grossRevenue = fromCents(acc.grossCents);
      const netRevenue = fromCents(acc.netCents);
      const commissionAmount = fromCents(acc.commissionCents);
      return {
        professionalId: acc.professionalId,
        professionalName: acc.professionalName,
        itemsCount: acc.itemsCount,
        grossRevenue,
        netRevenue,
        commissionAmount,
        effectiveCommissionRate:
          acc.netCents > 0 ? Number(((acc.commissionCents / acc.netCents) * 100).toFixed(2)) : 0,
        items: acc.items,
      };
    })
    .sort((a, b) => b.netRevenue - a.netRevenue);

  const totalRevenueCents =
    typeof comanda.total === 'number'
      ? Math.max(0, toCents(comanda.total))
      : netBaseCents + Math.max(0, toCents(comanda.surcharge || 0));

  const totalCommissionsCents = itemsBreakdown.reduce(
    (acc, bd) => acc + toCents(bd.commissionAmount),
    0
  );
  const cardFeesCents = Math.max(0, toCents(comanda.cardFeeTotal || 0));
  const studioNetRevenueCents = Math.max(
    0,
    totalRevenueCents - totalCommissionsCents - cardFeesCents
  );

  return {
    itemsBreakdown,
    byProfessional,
    totalRevenue: fromCents(totalRevenueCents),
    totalCommissions: fromCents(totalCommissionsCents),
    studioNetRevenue: fromCents(studioNetRevenueCents),
  };
}

/**
 * Retorna a fatia exata de faturamento e comissão de um profissional específico dentro de uma comanda.
 */
export function getComandaRevenueForProfessional(
  comanda: Comanda,
  professionalId: string,
  services: Service[],
  professionals: Professional[]
): {
  revenue: number;
  commission: number;
  itemsCount: number;
  hasParticipation: boolean;
} {
  if (!professionalId || !comandaInvolvesProfessional(comanda, professionalId)) {
    return { revenue: 0, commission: 0, itemsCount: 0, hasParticipation: false };
  }

  const split = getComandaProfessionalSplit(comanda, services, professionals);
  const match = split.byProfessional.find((p) => p.professionalId === professionalId);

  if (!match) {
    return { revenue: 0, commission: 0, itemsCount: 0, hasParticipation: false };
  }

  return {
    revenue: match.netRevenue,
    commission: match.commissionAmount,
    itemsCount: match.itemsCount,
    hasParticipation: true,
  };
}

/**
 * Verifica se um agendamento já possui uma comanda fechada associada para evitar dupla contagem.
 */
export function isAppointmentCoveredByClosedComanda(
  app: Appointment,
  closedComandas: Comanda[]
): boolean {
  return closedComandas.some(
    (c) =>
      c.status === 'fechada' &&
      (c.id === app.comandaId ||
        c.appointmentId === app.id ||
        (c.appointmentIds && c.appointmentIds.includes(app.id)) ||
        (c.items || []).some((it) => it.appointmentId === app.id))
  );
}

/**
 * Retorna a data de caixa (YYYY-MM-DD em America/Sao_Paulo) de uma comanda fechada.
 */
export function getComandaEffectiveDate(comanda: Comanda): string {
  if (comanda.status === 'fechada') {
    return toStudioDateString(comanda.closedAt || comanda.createdAt);
  }
  return toStudioDateString(comanda.createdAt);
}

/**
 * Calcula ganhos e volume de atendimentos de um profissional em determinado mês (YYYY-MM).
 */
export function computeProfessionalMonthMetrics(
  professionalId: string,
  comandas: Comanda[],
  appointments: Appointment[],
  services: Service[],
  professionals: Professional[],
  monthPrefix: string = getCurrentMonthPrefix()
): {
  grossRevenue: number;
  commissionEarnings: number;
  appointmentsCount: number;
} {
  const closedMonthComandas = comandas.filter((c) => {
    if (c.status !== 'fechada') return false;
    const dateRef = getComandaEffectiveDate(c);
    return dateRef.startsWith(monthPrefix);
  });

  let grossRevenueCents = 0;
  let commissionEarningsCents = 0;

  closedMonthComandas.forEach((cmd) => {
    const share = getComandaRevenueForProfessional(cmd, professionalId, services, professionals);
    if (share.hasParticipation) {
      grossRevenueCents += toCents(share.revenue);
      commissionEarningsCents += toCents(share.commission);
    }
  });

  const proMonthApps = appointments.filter(
    (a) =>
      a.professionalId === professionalId &&
      toStudioDateString(a.date).startsWith(monthPrefix) &&
      a.status !== 'cancelado'
  );

  // Inclui apenas agendamentos efetivamente pagos que não possuam comanda fechada associada
  proMonthApps.forEach((app) => {
    if (
      app.paymentStatus === 'pago' &&
      !isAppointmentCoveredByClosedComanda(app, closedMonthComandas)
    ) {
      const srv = services.find((s) => s.id === app.serviceId);
      const pro = professionals.find((p) => p.id === professionalId);
      const pct =
        typeof app.commissionPercentage === 'number'
          ? app.commissionPercentage
          : srv?.commissionPercentage ?? pro?.commissionPercentage ?? 40;
      const priceCents = toCents(app.price || 0);
      grossRevenueCents += priceCents;
      commissionEarningsCents += calcPercentCents(priceCents, pct);
    }
  });

  return {
    grossRevenue: fromCents(grossRevenueCents),
    commissionEarnings: fromCents(commissionEarningsCents),
    appointmentsCount: proMonthApps.length,
  };
}

/**
 * Calcula os saldos individuais de repasse de comissão por profissional:
 * - pendingAmount: comandas fechadas com itens pendentes de pagamento
 * - paidAmount: comandas fechadas com itens já liquidados (payoutStatus === 'pago')
 * - forecastAmount: comandas abertas + agendamentos em aberto/previstos (não garantido ainda)
 */
export function computeProfessionalCommissionBalances(
  comandas: Comanda[],
  appointments: Appointment[],
  services: Service[],
  professionals: Professional[],
  options?: { monthPrefix?: string }
): Record<string, ProfessionalCommissionSummary> {
  const result: Record<string, ProfessionalCommissionSummary> = {};
  const monthPrefix = options?.monthPrefix;

  const ensureSummary = (proId: string): ProfessionalCommissionSummary => {
    if (!result[proId]) {
      result[proId] = {
        professionalId: proId,
        pendingAmount: 0,
        paidAmount: 0,
        totalEarned: 0,
        forecastAmount: 0,
        pendingCount: 0,
        paidCount: 0,
        pendingItems: [],
        paidItems: [],
      };
    }
    return result[proId];
  };

  professionals.forEach((p) => ensureSummary(p.id));

  const centsAcc: Record<
    string,
    { pendingCents: number; paidCents: number; forecastCents: number }
  > = {};
  const getCents = (proId: string) => {
    if (!centsAcc[proId]) {
      centsAcc[proId] = { pendingCents: 0, paidCents: 0, forecastCents: 0 };
    }
    return centsAcc[proId];
  };

  const closedComandas = comandas.filter((c) => c.status === 'fechada');

  closedComandas.forEach((cmd) => {
    const cashDate = getComandaEffectiveDate(cmd);
    if (monthPrefix && !cashDate.startsWith(monthPrefix)) {
      return;
    }

    const split = getComandaProfessionalSplit(cmd, services, professionals);
    split.itemsBreakdown.forEach((bd) => {
      if (bd.professionalId === '__studio__' || bd.commissionAmount <= 0) return;

      const summary = ensureSummary(bd.professionalId);
      const acc = getCents(bd.professionalId);
      const commCents = toCents(bd.commissionAmount);
      const payoutStatus: 'pendente' | 'pago' =
        bd.item.payoutStatus === 'pago' ? 'pago' : 'pendente';

      const entry: CommissionBalanceEntry = {
        key: `${cmd.id}::${bd.item.id}`,
        comandaId: cmd.id,
        itemId: bd.item.id,
        itemName: bd.item.name,
        clientName: cmd.clientName,
        date: cashDate,
        grossAmount: bd.grossAmount,
        netAmount: bd.netAmount,
        commissionPercentage: bd.commissionPercentage,
        commissionAmount: bd.commissionAmount,
        payoutStatus,
        payoutId: bd.item.payoutId,
        payoutAt: bd.item.payoutAt,
      };

      if (payoutStatus === 'pago') {
        acc.paidCents += commCents;
        summary.paidCount += 1;
        summary.paidItems.push(entry);
      } else {
        acc.pendingCents += commCents;
        summary.pendingCount += 1;
        summary.pendingItems.push(entry);
      }
    });
  });

  // Previsão: comandas ainda abertas
  comandas
    .filter((c) => c.status === 'aberta')
    .forEach((cmd) => {
      const openDate = toStudioDateString(cmd.createdAt);
      if (monthPrefix && !openDate.startsWith(monthPrefix)) return;
      const split = getComandaProfessionalSplit(cmd, services, professionals);
      split.itemsBreakdown.forEach((bd) => {
        if (bd.professionalId === '__studio__' || bd.commissionAmount <= 0) return;
        ensureSummary(bd.professionalId);
        getCents(bd.professionalId).forecastCents += toCents(bd.commissionAmount);
      });
    });

  // Previsão: agendamentos não cancelados sem comanda associada
  appointments
    .filter((a) => a.status !== 'cancelado' && a.paymentStatus !== 'pago')
    .forEach((app) => {
      const appDate = toStudioDateString(app.date);
      if (monthPrefix && !appDate.startsWith(monthPrefix)) return;
      const hasOpenOrClosedComanda = comandas.some(
        (c) =>
          (c.status === 'aberta' || c.status === 'fechada') &&
          (c.id === app.comandaId ||
            c.appointmentId === app.id ||
            (c.appointmentIds && c.appointmentIds.includes(app.id)) ||
            (c.items || []).some((it) => it.appointmentId === app.id))
      );
      if (hasOpenOrClosedComanda) return;

      const srv = services.find((s) => s.id === app.serviceId);
      const pro = professionals.find((p) => p.id === app.professionalId);
      const pct =
        typeof app.commissionPercentage === 'number'
          ? app.commissionPercentage
          : srv?.commissionPercentage ?? pro?.commissionPercentage ?? 40;
      const commCents = calcPercentCents(toCents(app.price || 0), pct);
      ensureSummary(app.professionalId);
      getCents(app.professionalId).forecastCents += commCents;
    });

  Object.keys(result).forEach((proId) => {
    const acc = getCents(proId);
    result[proId].pendingAmount = fromCents(acc.pendingCents);
    result[proId].paidAmount = fromCents(acc.paidCents);
    result[proId].totalEarned = fromCents(acc.pendingCents + acc.paidCents);
    result[proId].forecastAmount = fromCents(acc.forecastCents);
    result[proId].pendingItems.sort((a, b) => b.date.localeCompare(a.date));
    result[proId].paidItems.sort((a, b) => b.date.localeCompare(a.date));
  });

  return result;
}
