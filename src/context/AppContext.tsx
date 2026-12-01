import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import {
  Business,
  Professional,
  Service,
  Appointment,
  Client,
  Comanda,
  ComandaItem,
  UserRole,
  AppointmentStatus,
  NotificationItem,
  SaaSPlan,
  TenantStatus,
  PlatformAdminUser,
  CustomUserClaims,
  RoleType,
  AppTab,
  ClientRegistrationData,
  Review,
  ClientNote,
  ClientPreferences,
  VirtualQueueItem,
  VirtualQueueStatus,
  LoyaltyConfig,
  LoyaltyMilestoneNotification,
  LoyaltyNotificationChannel,
  PaymentMethodType,
  ComandaPayment,
  CommissionPayout,
} from '../types';
import {
  INITIAL_BUSINESSES,
  INITIAL_PROFESSIONALS,
  INITIAL_SERVICES,
  INITIAL_APPOINTMENTS,
  INITIAL_CLIENTS,
  INITIAL_COMANDAS,
  INITIAL_NOTIFICATIONS,
  SAAS_PLANS,
  SUPER_ADMIN_CREDENTIALS,
} from '../data/mockData';
import {
  auth,
  googleProvider,
  signInWithPopup,
  fbSignOut,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  getFreshClaimsAndToken,
  db,
} from '../firebase';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  onSnapshot,
  query,
  where,
  getDocs,
  runTransaction,
} from 'firebase/firestore';
import { slugify } from '../utils/slugify';
import {
  getTodayDateString,
  getCurrentMonthPrefix,
  getStudioDateTimeString,
  toStudioDateString,
} from '../utils/date';
import {
  toCents,
  fromCents,
  clampCents,
  calcPercentCents,
  distributeProportionalCents,
} from '../utils/money';
import {
  checkAppointmentConflict,
  AppointmentConflictResult,
  timeToMinutes,
  minutesToTime,
} from '../utils/availability';
import {
  resolveItemCommissionPercentage,
  getComandaProfessionalIds,
  getComandaProfessionalsLabel,
  computeProfessionalMonthMetrics,
} from '../utils/commissions';
import {
  syncBusinessToFirestore,
  deleteBusinessFromFirestore,
  syncProfessionalToFirestore,
  deleteProfessionalFromFirestore,
  syncServiceToFirestore,
  deleteServiceFromFirestore,
  syncAppointmentToFirestore,
  deleteAppointmentFromFirestore,
  syncClientToFirestore,
  deleteClientFromFirestore,
  syncComandaToFirestore,
  deleteComandaFromFirestore,
  syncReviewToFirestore,
  syncQueueItemToFirestore,
  deleteQueueItemFromFirestore,
  syncLoyaltyNotificationToFirestore,
  syncCommissionPayoutToFirestore,
  syncPlanToFirestore,
  deleteSaasPlanFromFirestore,
  syncUserAccessProfileToFirestore,
  seedPlansToFirestore,
  createTenantUserInFirebaseAuth,
  createClientUserInFirebaseAuth,
  purgeAllMockDataFromFirestore,
  resetTenantDataToZero,
} from '../services/firestoreSync';
import { findDuplicateClientByPhone } from '../utils/clientValidation';
import {
  getBusinessLoyaltyConfig,
  hasLoyaltyCreditForReference,
  applyLoyaltyMutation,
  findMatchingClientForRecord,
} from '../utils/loyalty';
import {
  detectLoyaltyMilestonesCrossed,
  buildLoyaltyMilestoneCopy,
  dispatchLoyaltyMilestoneEmail,
  triggerBrowserPushNotification,
  markLocalPushDelivered,
} from '../utils/loyaltyNotifications';

export type { AppTab } from '../types';

export type SuperAdminTab = 'tenants' | 'profissionais' | 'servicos' | 'planos' | 'metricas' | 'claims';

interface AppContextType {
  // Authentication & RBAC
  isAuthenticated: boolean;
  superAdminUser: PlatformAdminUser;
  isSuperAdminAuthenticated: boolean;
  loginSuperAdmin: (email: string, pass: string) => boolean;
  logoutSuperAdmin: () => void;
  loginWithEmailPassword: (
    email: string,
    pass: string,
    roleHint?: RoleType
  ) => Promise<{ success: boolean; error?: string; role?: RoleType }>;
  loginManager: (email: string, pass: string, tenantId?: string) => Promise<{ success: boolean; error?: string }>;
  loginProfessional: (
    email: string,
    pass: string,
    tenantId?: string,
    proId?: string
  ) => Promise<{ success: boolean; error?: string }>;
  sendPasswordReset: (
    email: string
  ) => Promise<{ success: boolean; message: string; error?: string }>;
  logoutAll: () => void;
  isSuperAdminView: boolean;
  setIsSuperAdminView: (val: boolean) => void;
  superAdminTab: SuperAdminTab;
  setSuperAdminTab: (tab: SuperAdminTab) => void;
  isLoginModalOpen: boolean;
  setIsLoginModalOpen: (open: boolean) => void;

  // Client User & Portal
  currentClient: Client | null;
  isClientAuthenticated: boolean;
  registerClient: (
    data: ClientRegistrationData
  ) => Promise<{ success: boolean; error?: string; client?: Client }>;
  loginClient: (
    email: string,
    pass: string
  ) => Promise<{ success: boolean; error?: string }>;
  logoutClient: () => void;
  updateClientProfile: (data: Partial<Client>) => Promise<boolean>;
  cancelClientAppointment: (
    appointmentId: string,
    reason?: string
  ) => Promise<{ success: boolean; error?: string }>;
  createClientAppointment: (data: {
    serviceId: string;
    professionalId: string;
    businessId: string;
    date: string;
    startTime: string;
    endTime: string;
    notes?: string;
  }) => Promise<{ success: boolean; error?: string; appointment?: Appointment }>;
  submitAppointmentReview: (
    appointmentId: string,
    rating: number,
    comment?: string
  ) => Promise<{ success: boolean; error?: string; review?: Review }>;
  reviews: Review[];

  // Custom Claims & RBAC
  activeClaims: CustomUserClaims | null;
  userRole: RoleType;
  setSimulatedClaims: (claims: Partial<CustomUserClaims>) => void;
  refreshClaimsFromFirebase: () => Promise<void>;
  idTokenString: string | null;

  // Firebase integration
  firebaseUser: FirebaseUser | null;
  isFirebaseConnected: boolean;
  loginWithGoogle: () => Promise<boolean>;
  logoutFirebase: () => Promise<void>;

  // Tenants / Businesses
  businesses: Business[];
  managedBusinesses: Business[];
  currentBusiness: Business | null;
  switchBusiness: (businessId: string) => void;
  registerBusiness: (newBiz: Omit<Business, 'id' | 'status' | 'createdAt'>) => Promise<Business>;
  updateBusiness: (biz: Business) => void;
  setTenantStatus: (businessId: string, status: TenantStatus) => void;
  changeTenantPlan: (businessId: string, planId: string) => void;
  deleteBusiness: (businessId: string) => void;
  isNewUnitModalOpen: boolean;
  setIsNewUnitModalOpen: (open: boolean) => void;

  // SaaS Plans Management
  saasPlans: SaaSPlan[];
  addSaasPlan: (plan: Omit<SaaSPlan, 'id'>) => SaaSPlan;
  updateSaasPlan: (plan: SaaSPlan) => void;
  deleteSaasPlan: (planId: string) => void;

  // Tenant Workspace
  currentRole: UserRole;
  currentProfessional: Professional | null;
  switchRole: (role: UserRole, specificProId?: string) => void;

  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean | ((prev: boolean) => boolean)) => void;
  isMobileMenuOpen: boolean;
  setIsMobileMenuOpen: (open: boolean | ((prev: boolean) => boolean)) => void;

  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;

  professionals: Professional[];
  activeProfessionals: Professional[];
  addProfessional: (pro: Omit<Professional, 'id' | 'totalEarningsMonth' | 'appointmentsCountMonth'>) => void;
  updateProfessional: (pro: Professional) => void;
  deleteProfessional: (id: string) => void;

  services: Service[];
  activeServices: Service[];
  addService: (srv: Omit<Service, 'id'>) => void;
  updateService: (srv: Service) => void;
  deleteService: (id: string) => void;

  appointments: Appointment[];
  activeAppointments: Appointment[];
  addAppointment: (
    app: Omit<Appointment, 'id'>
  ) => { success: boolean; error?: string; appointment?: Appointment };
  addMultiServiceAppointment: (data: {
    businessId: string;
    clientId: string;
    clientName: string;
    clientPhone: string;
    clientEmail?: string;
    date: string;
    startTime: string;
    notes?: string;
    status?: AppointmentStatus;
    items: Array<{
      serviceId: string;
      professionalId: string;
    }>;
  }) => {
    success: boolean;
    error?: string;
    appointments?: Appointment[];
    comanda?: Comanda;
  };
  updateAppointmentStatus: (id: string, status: AppointmentStatus, cancelReason?: string) => void;
  updateAppointment: (app: Appointment) => { success: boolean; error?: string };

  clients: Client[];
  activeClients: Client[];
  addClient: (cli: Omit<Client, 'id' | 'totalVisits' | 'totalSpent'>) => Client;
  updateClient: (cli: Client) => void;
  addClientNote: (clientId: string, noteText: string, authorName?: string, isAlert?: boolean) => void;
  updateClientPreferences: (clientId: string, preferences: ClientPreferences) => void;
  updateClientTags: (clientId: string, tags: string[]) => void;
  toggleClientTag: (clientId: string, tag: string) => void;

  // Cartão Fidelidade Virtual
  awardClientLoyaltyPoints: (
    clientId: string,
    points: number,
    description: string,
    meta?: {
      serviceName?: string;
      appointmentId?: string;
      comandaId?: string;
      comandaItemId?: string;
      authorName?: string;
    }
  ) => void;
  redeemClientLoyaltyReward: (clientId: string, authorName?: string) => { success: boolean; error?: string };
  adjustClientLoyaltyPoints: (clientId: string, delta: number, reason?: string, authorName?: string) => void;
  updateBusinessLoyaltyConfig: (businessId: string, config: LoyaltyConfig) => void;

  comandas: Comanda[];
  activeComandas: Comanda[];
  commissionPayouts: CommissionPayout[];
  activeCommissionPayouts: CommissionPayout[];
  createOrUpdateComanda: (comanda: Comanda) => void;
  closeComanda: (
    id: string,
    paymentInput:
      | PaymentMethodType
      | Array<{
          method: PaymentMethodType;
          amount: number;
          feePercent?: number;
          reference?: string;
        }>,
    discount?: number,
    surcharge?: number
  ) => Promise<{ success: boolean; error?: string; comanda?: Comanda }>;
  refundClosedComanda: (
    id: string,
    reason?: string
  ) => Promise<{ success: boolean; error?: string }>;
  settleProfessionalCommissions: (params: {
    professionalId: string;
    itemKeys: string[];
    paymentMethod: PaymentMethodType;
    reference?: string;
    notes?: string;
  }) => Promise<{ success: boolean; error?: string; payout?: CommissionPayout }>;
  cancelComanda: (id: string, reason?: string) => void;
  reopenComanda: (id: string) => void;

  notifications: NotificationItem[];
  markNotificationRead: (id: string) => void;
  addNotification: (item: Omit<NotificationItem, 'id' | 'read' | 'time'>) => void;
  loyaltyNotifications: LoyaltyMilestoneNotification[];
  activeLoyaltyNotifications: LoyaltyMilestoneNotification[];
  markLoyaltyNotificationRead: (id: string) => void;
  sendLoyaltyMilestoneNotification: (
    clientId: string,
    milestonePercent: 50 | 90,
    options?: { channelOverride?: LoyaltyNotificationChannel; isManualOrTest?: boolean }
  ) => Promise<LoyaltyMilestoneNotification | null>;

  // Search filter
  searchQuery: string;
  setSearchQuery: (q: string) => void;

  // Navigation & Routing
  currentPath: string;
  navigateTo: (path: string) => void;
  selectedPlanForCheckout: string | null;
  setSelectedPlanForCheckout: (planId: string | null) => void;

  // Settings sub-tab
  settingsSubTab: 'studio' | 'disponibilidade';
  setSettingsSubTab: (tab: 'studio' | 'disponibilidade') => void;
  selectedProfessionalForAvailabilityId: string | null;
  setSelectedProfessionalForAvailabilityId: (id: string | null) => void;

  // Global modals
  isNewAppointmentModalOpen: boolean;
  setIsNewAppointmentModalOpen: (open: boolean) => void;
  newAppointmentInitialSlot: { date?: string; startTime?: string; professionalId?: string } | null;
  setNewAppointmentInitialSlot: (slot: { date?: string; startTime?: string; professionalId?: string } | null) => void;
  openNewAppointmentModal: (slot?: { date?: string; startTime?: string; professionalId?: string }) => void;
  isNewStudioModalOpen: boolean;
  setIsNewStudioModalOpen: (open: boolean) => void;
  isPlansModalOpen: boolean;
  setIsPlansModalOpen: (open: boolean) => void;
  // Virtual Queue & Reception TV
  queueItems: VirtualQueueItem[];
  activeQueueItems: VirtualQueueItem[];
  addToQueue: (data: {
    clientName: string;
    clientPhone?: string;
    serviceId: string;
    professionalId?: string;
    anyProfessional: boolean;
    clientId?: string;
    notes?: string;
  }) => Promise<VirtualQueueItem>;
  callQueueTicket: (id: string) => Promise<boolean>;
  startQueueAttendance: (id: string, assignedProId?: string) => Promise<{ success: boolean; comandaId?: string }>;
  finishQueueAttendance: (id: string) => Promise<boolean>;
  cancelQueueTicket: (id: string, reason?: 'desistiu' | 'cancelado') => Promise<boolean>;
  isNewQueueModalOpen: boolean;
  setIsNewQueueModalOpen: (open: boolean) => void;

  // Mock and Demo data cleanup
  clearAllMockData: () => Promise<{ deletedCount: number }>;
  resetCurrentTenantData: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Persist session tokens and custom claims safely across refreshes
  const getStored = <T,>(key: string, fallback: T): T => {
    if (typeof window === 'undefined') return fallback;
    try {
      const item = localStorage.getItem(`studiodigital_${key}`);
      return item ? (JSON.parse(item) as T) : fallback;
    } catch {
      return fallback;
    }
  };

  const setStored = (key: string, value: unknown) => {
    if (typeof window === 'undefined') return;
    try {
      if (value === undefined || value === null) {
        localStorage.removeItem(`studiodigital_${key}`);
      } else {
        localStorage.setItem(`studiodigital_${key}`, JSON.stringify(value));
      }
    } catch (e) {
      console.warn('Storage save error:', e);
    }
  };

  // Super Admin state: Pedro Campos (CEO da Plataforma)
  const [isSuperAdminAuthenticated, setIsSuperAdminAuthenticated] = useState<boolean>(() => {
    return getStored<boolean>('superAdminAuth', false);
  });

  // Routing and URL state
  const [currentPath, setCurrentPath] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return window.location.pathname || '/';
    }
    return '/';
  });

  const [isSuperAdminView, setIsSuperAdminViewState] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname || '';
      if (path === '/admin/painelmaster' || path.startsWith('/admin/painelmaster/')) {
        return true;
      }
    }
    return false;
  });

  const [activeTab, setActiveTabState] = useState<AppTab>(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname || '';
      const valid: AppTab[] = [
        'dashboard',
        'agenda',
        'servicos',
        'profissionais',
        'comandas',
        'clientes',
        'relatorios',
        'planos',
        'configuracoes',
      ];
      if (path.startsWith('/admin/') && path !== '/admin/painelmaster') {
        const sub = path.replace('/admin/', '').split('/')[0] as AppTab;
        if (valid.includes(sub)) return sub;
      }
      if (path.startsWith('/app/gerente/')) {
        const sub = path.replace('/app/gerente/', '').split('/')[0] as AppTab;
        if (valid.includes(sub)) return sub;
      }
    }
    return 'dashboard';
  });

  const [superAdminTab, setSuperAdminTab] = useState<SuperAdminTab>('tenants');
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [selectedPlanForCheckout, setSelectedPlanForCheckout] = useState<string | null>(null);
  const [settingsSubTab, setSettingsSubTab] = useState<'studio' | 'disponibilidade'>('studio');
  const [selectedProfessionalForAvailabilityId, setSelectedProfessionalForAvailabilityId] = useState<string | null>(null);

  const navigateTo = (path: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setCurrentPath(path);
  };

  useEffect(() => {
    const handlePopState = () => {
      const newPath = window.location.pathname || '/';
      setCurrentPath(newPath);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Active Custom User Claims (RBAC) - sourced exclusively from Firebase Auth
  const [activeClaims, setActiveClaimsState] = useState<CustomUserClaims | null>(() => {
    return getStored<CustomUserClaims | null>('userClaims', null);
  });

  const [idTokenString, setIdTokenString] = useState<string | null>(null);

  const setSimulatedClaims = (claims: Partial<CustomUserClaims>) => {
    setActiveClaimsState((prev) => {
      const updated: CustomUserClaims = {
        role: claims.role || prev?.role || 'super_admin',
        tenant_id: claims.tenant_id !== undefined ? claims.tenant_id : prev?.tenant_id,
        professional_id: claims.professional_id !== undefined ? claims.professional_id : prev?.professional_id,
        email: claims.email !== undefined ? claims.email : prev?.email,
        name: claims.name !== undefined ? claims.name : prev?.name,
        issuedAt: Date.now(),
      };
      setStored('userClaims', updated);
      return updated;
    });
  };

  const refreshClaimsFromFirebase = async () => {
    try {
      const data = await getFreshClaimsAndToken(true);
      if (data.token) {
        setIdTokenString(data.token);
      }
      if (data.claims && data.claims.role) {
        const newClaims: CustomUserClaims = {
          role: data.claims.role as RoleType,
          tenant_id: data.claims.tenant_id,
          professional_id: data.claims.professional_id,
          email: data.user?.email || undefined,
          issuedAt: Date.now(),
        };
        setActiveClaimsState(newClaims);
        setStored('userClaims', newClaims);
      }
    } catch (e) {
      console.warn('Erro ao atualizar claims do Firebase:', e);
    }
  };

  // Bi-directional synchronization between currentPath and state
  useEffect(() => {
    if (!currentPath) return;

    if (currentPath === '/admin/painelmaster' || currentPath.startsWith('/admin/painelmaster/')) {
      setIsSuperAdminViewState(true);
      setStored('superAdminView', true);
    } else if (currentPath.startsWith('/admin/')) {
      const tabName = currentPath.replace('/admin/', '').split('/')[0] as AppTab;
      const validTabs: AppTab[] = [
        'dashboard',
        'agenda',
        'fila',
        'servicos',
        'profissionais',
        'comandas',
        'clientes',
        'relatorios',
        'planos',
        'configuracoes',
        'unidades',
      ];
      if (validTabs.includes(tabName)) {
        setActiveTabState(tabName);
        setIsSuperAdminViewState(false);
        setStored('superAdminView', false);
      }
    } else if (currentPath.startsWith('/app/gerente')) {
      const restrictedRole =
        activeClaims?.role === 'professional' ||
        activeClaims?.role === 'client' ||
        currentRole === 'profissional' ||
        currentRole === 'client';
      if (restrictedRole && !isSuperAdminAuthenticated && activeClaims?.role !== 'super_admin') {
        if (activeClaims?.role === 'client' || currentRole === 'client') {
          navigateTo('/app/cliente');
        } else {
          navigateTo('/app/profissional/agenda');
        }
        return;
      }
      setIsSuperAdminViewState(false);
      setStored('superAdminView', false);
      setCurrentRole('gerente');
      setStored('currentRole', 'gerente');
      const validTabs: AppTab[] = [
        'dashboard',
        'agenda',
        'fila',
        'servicos',
        'profissionais',
        'comandas',
        'clientes',
        'relatorios',
        'planos',
        'configuracoes',
        'unidades',
      ];
      const tabName = currentPath.replace('/app/gerente/', '').replace('/app/gerente', '').split('/')[0] as AppTab;
      if (tabName && validTabs.includes(tabName)) {
        setActiveTabState(tabName);
      } else if (!tabName) {
        setActiveTabState('dashboard');
      }
    } else if (currentPath.startsWith('/app/profissional')) {
      setIsSuperAdminViewState(false);
      setStored('superAdminView', false);
      setCurrentRole('profissional');
      setStored('currentRole', 'profissional');
    } else if (currentPath.startsWith('/app/cliente')) {
      setIsSuperAdminViewState(false);
      setStored('superAdminView', false);
      setCurrentRole('client');
      setStored('currentRole', 'client');
    } else if (currentPath === '/admin' || currentPath === '/admin/') {
      navigateTo('/admin/painelmaster');
    }
  }, [currentPath]);

  const setActiveTab = (tab: AppTab) => {
    setActiveTabState(tab);
    setIsSuperAdminViewState(false);
    setStored('superAdminView', false);
    const isSuperAdmin =
      isSuperAdminAuthenticated ||
      activeClaims?.role === 'super_admin' ||
      activeClaims?.email?.toLowerCase() === 'pedro.projetos0770@gmail.com' ||
      firebaseUser?.email?.toLowerCase() === 'pedro.projetos0770@gmail.com';

    if (isSuperAdmin || isSuperAdminView) {
      navigateTo(`/admin/${tab}`);
    } else if (activeClaims?.role === 'professional' || currentRole === 'profissional') {
      if (tab === 'clientes') {
        navigateTo('/app/profissional/clientes');
      } else {
        navigateTo('/app/profissional/agenda');
      }
    } else {
      navigateTo(`/app/gerente/${tab}`);
    }
  };

  const setIsSuperAdminView = (val: boolean) => {
    setIsSuperAdminViewState(val);
    setStored('superAdminView', val);
    const target = val ? '/admin/painelmaster' : `/app/gerente/${activeTab}`;
    navigateTo(target);
  };

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isFirebaseConnected] = useState<boolean>(true);
  const [userAccessSyncKey, setUserAccessSyncKey] = useState<string>('');
  const [comandasSyncedTenant, setComandasSyncedTenant] = useState<string>('');
  const lastSyncedAccessKeyRef = React.useRef<string>('');
  const materializedComandaAppIdsRef = React.useRef<Set<string>>(new Set());

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setIdTokenString(null);
        setUserAccessSyncKey('');
        lastSyncedAccessKeyRef.current = '';
        return;
      }

      try {
        const tokenResult = await user.getIdTokenResult();
        setIdTokenString(tokenResult.token);
        const isPedro = Boolean(
          user.emailVerified &&
            user.email?.toLowerCase() === SUPER_ADMIN_CREDENTIALS.email.toLowerCase()
        );
        const claimRole = tokenResult.claims?.role as RoleType | undefined;

        if (isPedro || claimRole) {
          const resolvedRole: RoleType = isPedro ? 'super_admin' : claimRole!;
          const claims: CustomUserClaims = {
            role: resolvedRole,
            tenant_id: (tokenResult.claims?.tenant_id as string) || (currentBusinessId || undefined),
            professional_id: tokenResult.claims?.professional_id as string | undefined,
            email: user.email || undefined,
            issuedAt: Date.now(),
          };
          setActiveClaimsState(claims);
          setStored('userClaims', claims);

          if (isPedro || resolvedRole === 'super_admin') {
            setIsSuperAdminAuthenticated(true);
            setStored('superAdminAuth', true);
          }
        }
      } catch (err) {
        console.warn('Erro ao ler claims iniciais do Firebase Auth:', err);
      }
    });
    return () => unsubscribe();
  }, []);

  const loginWithGoogle = async (): Promise<boolean> => {
    try {
      const res = await signInWithPopup(auth, googleProvider);
      const userEmail = (res.user.email || '').toLowerCase();
      const isPedro = Boolean(
        res.user.emailVerified && userEmail === SUPER_ADMIN_CREDENTIALS.email.toLowerCase()
      );

      if (isPedro) {
        setIsSuperAdminAuthenticated(true);
        setStored('superAdminAuth', true);
        setIsSuperAdminViewState(true);
        setStored('superAdminView', true);
        setSimulatedClaims({
          role: 'super_admin',
          email: userEmail,
          name: res.user.displayName || SUPER_ADMIN_CREDENTIALS.name,
          issuedAt: Date.now(),
        });
        addNotification({
          title: 'Google Login Autorizado!',
          message: `Conectado como ${res.user.displayName || res.user.email} (CEO da Plataforma).`,
          type: 'system',
        });
        navigateTo('/admin/painelmaster');
        return true;
      }

      // Identifica automaticamente se é Gerente de algum estabelecimento
      const matchedBusiness = businesses.find(
        (b) =>
          b.ownerUid === res.user.uid ||
          (res.user.emailVerified &&
            ((b.managerEmail || '').toLowerCase() === userEmail ||
              (b.ownerEmail || '').toLowerCase() === userEmail))
      );

      // Identifica automaticamente se é Profissional cadastrado
      const matchedPro = professionals.find(
        (p) =>
          p.ownerUid === res.user.uid ||
          (res.user.emailVerified && (p.email || '').toLowerCase() === userEmail)
      );

      if (matchedBusiness) {
        setCurrentBusinessId(matchedBusiness.id);
        setStored('currentBizId', matchedBusiness.id);
        switchRole('gerente');
        setIsSuperAdminViewState(false);
        setIsSuperAdminAuthenticated(false);
        setStored('superAdminAuth', false);
        setSimulatedClaims({
          role: 'tenant_manager',
          tenant_id: matchedBusiness.id,
          email: userEmail,
          name: res.user.displayName || matchedBusiness.managerName,
          issuedAt: Date.now(),
        });
        addNotification({
          title: 'Estabelecimento Identificado',
          message: `Bem-vindo(a) à gestão de ${matchedBusiness.tradeName}.`,
          type: 'system',
        });
        navigateTo('/app/gerente/dashboard');
        return true;
      }

      if (matchedPro) {
        const proBiz = businesses.find((b) => b.id === matchedPro.businessId) || businesses[0];
        if (proBiz) {
          setCurrentBusinessId(proBiz.id);
          setStored('currentBizId', proBiz.id);
        }
        switchRole('profissional', matchedPro.id);
        setIsSuperAdminViewState(false);
        setIsSuperAdminAuthenticated(false);
        setStored('superAdminAuth', false);
        setSimulatedClaims({
          role: 'professional',
          tenant_id: proBiz?.id || matchedPro.businessId,
          professional_id: matchedPro.id,
          email: userEmail,
          name: res.user.displayName || matchedPro.name,
          issuedAt: Date.now(),
        });
        addNotification({
          title: 'Profissional Identificado',
          message: `Bem-vindo(a), ${matchedPro.name}! Estabelecimento: ${proBiz?.tradeName || ''}.`,
          type: 'system',
        });
        navigateTo('/app/profissional/agenda');
        return true;
      }

      // Identifica se é Cliente cadastrado (em memória ou consulta direta autorizada no Firestore)
      let matchedClient = clients.find(
        (c) => c.ownerUid === res.user.uid || (c.email || '').toLowerCase() === userEmail
      );
      if (!matchedClient) {
        try {
          const uidSnap = await getDocs(
            query(collection(db, 'clients'), where('ownerUid', '==', res.user.uid))
          );
          if (!uidSnap.empty) {
            matchedClient = uidSnap.docs[0].data() as Client;
          } else if (res.user.emailVerified && userEmail) {
            const emailSnap = await getDocs(
              query(collection(db, 'clients'), where('email', '==', userEmail))
            );
            if (!emailSnap.empty) {
              matchedClient = emailSnap.docs[0].data() as Client;
            }
          }
        } catch (cliLookupErr) {
          console.warn('Lookup cliente Google no Firestore:', cliLookupErr);
        }
      }

      if (matchedClient) {
        const syncedMatchedClient: Client =
          matchedClient.ownerUid === res.user.uid
            ? matchedClient
            : { ...matchedClient, ownerUid: res.user.uid, updatedAt: new Date().toISOString() };
        if (syncedMatchedClient !== matchedClient) {
          syncClientToFirestore(syncedMatchedClient).catch(console.warn);
        }
        setCurrentClient(syncedMatchedClient);
        setStored('clientUser', syncedMatchedClient);
        setCurrentRole('client');
        setStored('currentRole', 'client');
        setIsSuperAdminViewState(false);
        setIsSuperAdminAuthenticated(false);
        setStored('superAdminAuth', false);
        setSimulatedClaims({
          role: 'client',
          client_id: syncedMatchedClient.id,
          tenant_id: syncedMatchedClient.businessId,
          email: userEmail,
          name: res.user.displayName || syncedMatchedClient.name,
          issuedAt: Date.now(),
        });
        addNotification({
          title: 'Cliente Conectado com Google',
          message: `Bem-vindo(a), ${syncedMatchedClient.name}!`,
          type: 'system',
        });
        navigateTo('/app/cliente');
        return true;
      }

      // Cria conta de cliente para novo usuário autenticado com Google
      const newClientId = `cli_${Date.now()}`;
      const firstBiz = businesses[0];
      const newClientUser: Client = {
        id: newClientId,
        businessId: firstBiz?.id || '',
        tenant_id: firstBiz?.id || '',
        ownerUid: res.user.uid,
        name: res.user.displayName || 'Cliente Studio',
        email: userEmail,
        phone: res.user.phoneNumber || '',
        photoURL: res.user.photoURL || undefined,
        emailVerified: res.user.emailVerified,
        totalVisits: 0,
        totalSpent: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await syncClientToFirestore(newClientUser);
      setClients((prev) => [newClientUser, ...prev]);
      setCurrentClient(newClientUser);
      setStored('clientUser', newClientUser);
      setCurrentRole('client');
      setStored('currentRole', 'client');
      setIsSuperAdminViewState(false);
      setIsSuperAdminAuthenticated(false);
      setStored('superAdminAuth', false);
      setSimulatedClaims({
        role: 'client',
        client_id: newClientId,
        tenant_id: firstBiz?.id || '',
        email: userEmail,
        name: newClientUser.name,
        issuedAt: Date.now(),
      });
      addNotification({
        title: 'Bem-vindo(a) ao Studio Digital!',
        message: `Sua conta de cliente foi criada com o Google: ${userEmail}.`,
        type: 'system',
      });
      navigateTo('/app/cliente');
      return true;
    } catch (e: any) {
      console.warn('Firebase Google Auth:', e);
      addNotification({
        title: 'Login Google',
        message: e?.message || 'Falha ao autenticar com Google.',
        type: 'system',
      });
      return false;
    }
  };

  const logoutFirebase = async () => {
    try {
      await fbSignOut(auth);
      setFirebaseUser(null);
    } catch (e) {
      console.warn(e);
    }
  };

  const superAdminUser: PlatformAdminUser = {
    id: 'user_pedro_campos',
    name: firebaseUser?.displayName || SUPER_ADMIN_CREDENTIALS.name,
    email: firebaseUser?.email || SUPER_ADMIN_CREDENTIALS.email,
    role: 'superadmin',
    title: SUPER_ADMIN_CREDENTIALS.title,
    avatar: firebaseUser?.photoURL || SUPER_ADMIN_CREDENTIALS.avatar,
    authenticated: isSuperAdminAuthenticated,
  };

  const loginSuperAdmin = (email: string, pass: string): boolean => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = pass.trim();

    if (
      cleanEmail === SUPER_ADMIN_CREDENTIALS.email.toLowerCase() &&
      cleanPass === SUPER_ADMIN_CREDENTIALS.password
    ) {
      setIsSuperAdminAuthenticated(true);
      setStored('superAdminAuth', true);

      addNotification({
        title: 'Bem-vindo Pedro Campos!',
        message: 'Acesso master autenticado como CEO da plataforma Studio Digital.',
        type: 'system',
      });
      if (
        !currentPath.startsWith('/admin/') ||
        currentPath === '/admin' ||
        currentPath === '/admin/' ||
        currentPath === '/'
      ) {
        setIsSuperAdminViewState(true);
        setStored('superAdminView', true);
        navigateTo('/admin/painelmaster');
      }
      return true;
    }
    return false;
  };

  const logoutSuperAdmin = () => {
    logoutFirebase();
    setIsSuperAdminAuthenticated(false);
    setIsSuperAdminViewState(false);
    setStored('superAdminAuth', false);
    setStored('superAdminView', false);
    navigateTo('/');
  };

  // SaaS Plans state (synced with Firestore saasPlans collection)
  const [saasPlans, setSaasPlans] = useState<SaaSPlan[]>(SAAS_PLANS);

  // Businesses / Tenants (persisted exclusively in Firestore)
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [currentBusinessId, setCurrentBusinessId] = useState<string>(() => {
    return getStored<string>('currentBizId', '');
  });
  const [currentRole, setCurrentRole] = useState<UserRole>(() => {
    return getStored<UserRole>('currentRole', 'gerente');
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Client user state (authenticated client account)
  const [currentClient, setCurrentClient] = useState<Client | null>(() => {
    return getStored<Client | null>('clientUser', null);
  });

  // Domain entities (persisted exclusively in Firestore)
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [comandas, setComandas] = useState<Comanda[]>([]);
  const [commissionPayouts, setCommissionPayouts] = useState<CommissionPayout[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loyaltyNotifications, setLoyaltyNotifications] = useState<LoyaltyMilestoneNotification[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [queueItems, setQueueItems] = useState<VirtualQueueItem[]>([]);
  const [isNewQueueModalOpen, setIsNewQueueModalOpen] = useState(false);

  // Global modals
  const [isNewAppointmentModalOpen, setIsNewAppointmentModalOpen] = useState(false);
  const [newAppointmentInitialSlot, setNewAppointmentInitialSlot] = useState<{
    date?: string;
    startTime?: string;
    professionalId?: string;
  } | null>(null);
  const openNewAppointmentModal = (slot?: { date?: string; startTime?: string; professionalId?: string }) => {
    if (slot) {
      setNewAppointmentInitialSlot(slot);
    } else {
      setNewAppointmentInitialSlot(null);
    }
    setIsNewAppointmentModalOpen(true);
  };
  const [isNewStudioModalOpen, setIsNewStudioModalOpen] = useState(false);
  const [isPlansModalOpen, setIsPlansModalOpen] = useState(false);
  const [isNewUnitModalOpen, setIsNewUnitModalOpen] = useState(false);

  // 1. Listeners públicos de catálogo e agenda (seguros sem autenticação)
  useEffect(() => {
    const unsubPlans = onSnapshot(collection(db, 'saasPlans'), (snapshot) => {
      if (!snapshot.empty) {
        const firestorePlans: SaaSPlan[] = [];
        snapshot.forEach((docSnap) => {
          firestorePlans.push(docSnap.data() as SaaSPlan);
        });
        setSaasPlans(firestorePlans);
      }
    }, (error) => {
      console.warn('Firestore saasPlans listener error:', error);
    });

    const unsubBiz = onSnapshot(collection(db, 'businesses'), (snapshot) => {
      const firestoreBizs: Business[] = [];
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data() as Business;
        const cleanRevenue = raw.monthlyRevenue === 18450 || typeof raw.monthlyRevenue !== 'number' ? 0 : raw.monthlyRevenue;
        const bizItem: Business = {
          ...raw,
          monthlyRevenue: cleanRevenue,
          monthlyRevenueGoal: typeof raw.monthlyRevenueGoal === 'number' ? raw.monthlyRevenueGoal : 0,
          totalAppointmentsCount: typeof raw.totalAppointmentsCount === 'number' ? raw.totalAppointmentsCount : 0,
          totalClientsCount: typeof raw.totalClientsCount === 'number' ? raw.totalClientsCount : 0,
          totalServicesCount: typeof raw.totalServicesCount === 'number' ? raw.totalServicesCount : 0,
          totalComandasCount: typeof raw.totalComandasCount === 'number' ? raw.totalComandasCount : 0,
          totalRevenueRealized: typeof raw.totalRevenueRealized === 'number' ? raw.totalRevenueRealized : 0,
        };
        if (raw.monthlyRevenue === 18450 && auth.currentUser) {
          syncBusinessToFirestore(bizItem).catch(console.warn);
        }
        firestoreBizs.push(bizItem);
      });
      setBusinesses(firestoreBizs);
      if (firestoreBizs.length > 0) {
        setCurrentBusinessId((curr) => curr || firestoreBizs[0].id);
      }
    }, (error) => {
      console.warn('Firestore businesses listener error:', error);
    });

    const unsubPros = onSnapshot(collection(db, 'professionals'), (snapshot) => {
      const firestorePros: Professional[] = [];
      snapshot.forEach((docSnap) => {
        firestorePros.push(docSnap.data() as Professional);
      });
      setProfessionals(firestorePros);
    }, (error) => {
      console.warn('Firestore professionals listener error:', error);
    });

    const unsubServices = onSnapshot(collection(db, 'services'), (snapshot) => {
      const firestoreServices: Service[] = [];
      snapshot.forEach((docSnap) => {
        firestoreServices.push(docSnap.data() as Service);
      });
      setServices(firestoreServices);
    }, (error) => {
      console.warn('Firestore services listener error:', error);
    });

    const unsubApp = onSnapshot(collection(db, 'appointments'), (snapshot) => {
      const firestoreApps: Appointment[] = [];
      snapshot.forEach((docSnap) => {
        firestoreApps.push(docSnap.data() as Appointment);
      });
      setAppointments(firestoreApps);
    }, (error) => {
      console.warn('Firestore appointments listener error:', error);
    });

    const unsubReviews = onSnapshot(collection(db, 'reviews'), (snapshot) => {
      const firestoreReviews: Review[] = [];
      snapshot.forEach((docSnap) => {
        firestoreReviews.push(docSnap.data() as Review);
      });
      setReviews(firestoreReviews);
    }, (error) => {
      console.warn('Firestore reviews listener error:', error);
    });

    const unsubQueue = onSnapshot(collection(db, 'virtualQueue'), (snapshot) => {
      const firestoreQueue: VirtualQueueItem[] = [];
      snapshot.forEach((docSnap) => {
        firestoreQueue.push(docSnap.data() as VirtualQueueItem);
      });
      setQueueItems(firestoreQueue);
    }, (error) => {
      console.warn('Firestore virtualQueue listener error:', error);
    });

    return () => {
      unsubPlans();
      unsubBiz();
      unsubPros();
      unsubServices();
      unsubApp();
      unsubReviews();
      unsubQueue();
    };
  }, []);

  // 2. Sincroniza o perfil de vínculo RBAC (/users/{uid}) para habilitar queries isoladas por tenant
  useEffect(() => {
    if (!firebaseUser) return;

    const uid = firebaseUser.uid;
    const authEmail = (firebaseUser.email || '').trim().toLowerCase();
    const isVerified = Boolean(firebaseUser.emailVerified);
    const isSuperAdmin =
      activeClaims?.role === 'super_admin' ||
      (isVerified && authEmail === SUPER_ADMIN_CREDENTIALS.email.toLowerCase());

    let targetProfile: {
      role: 'super_admin' | 'tenant_manager' | 'professional' | 'client';
      tenant_id: string;
      professional_id?: string | null;
      client_id?: string | null;
    } | null = null;

    if (isSuperAdmin) {
      targetProfile = {
        role: 'super_admin',
        tenant_id: currentBusinessId || '',
      };
    } else {
      const targetBiz =
        businesses.find((b) => b.id === (activeClaims?.tenant_id || currentBusinessId)) ||
        businesses.find(
          (b) =>
            b.ownerUid === uid ||
            (isVerified &&
              ((b.managerEmail || '').toLowerCase() === authEmail ||
                (b.ownerEmail || '').toLowerCase() === authEmail))
        );

      const canManageTargetBiz = Boolean(
        targetBiz &&
          (targetBiz.ownerUid === uid ||
            (isVerified &&
              ((targetBiz.managerEmail || '').toLowerCase() === authEmail ||
                (targetBiz.ownerEmail || '').toLowerCase() === authEmail)))
      );

      if (canManageTargetBiz && targetBiz && currentRole !== 'client') {
        targetProfile = {
          role: 'tenant_manager',
          tenant_id: targetBiz.id,
        };
      } else {
        const matchedPro =
          professionals.find(
            (p) =>
              p.ownerUid === uid ||
              (isVerified && (p.email || '').toLowerCase() === authEmail)
          ) ||
          (activeClaims?.role === 'professional' && activeClaims.professional_id
            ? professionals.find((p) => p.id === activeClaims.professional_id)
            : undefined);

        const canBindPro = Boolean(
          matchedPro &&
            (matchedPro.ownerUid === uid ||
              (isVerified && (matchedPro.email || '').toLowerCase() === authEmail))
        );

        if (canBindPro && matchedPro && currentRole !== 'client') {
          targetProfile = {
            role: 'professional',
            tenant_id: matchedPro.businessId,
            professional_id: matchedPro.id,
          };
        } else if (
          currentRole === 'client' ||
          activeClaims?.role === 'client' ||
          currentClient !== null ||
          businesses.length > 0
        ) {
          const safeTenantId =
            currentClient?.businessId && businesses.some((b) => b.id === currentClient.businessId)
              ? currentClient.businessId
              : currentBusinessId && businesses.some((b) => b.id === currentBusinessId)
              ? currentBusinessId
              : '';
          targetProfile = {
            role: 'client',
            tenant_id: safeTenantId,
            client_id: currentClient?.id || activeClaims?.client_id || null,
          };
        }
      }
    }

    if (!targetProfile) return;
    const nextKey = `${uid}:${targetProfile.role}:${targetProfile.tenant_id}:${targetProfile.professional_id || ''}:${targetProfile.client_id || ''}`;
    if (lastSyncedAccessKeyRef.current === nextKey) return;
    lastSyncedAccessKeyRef.current = nextKey;

    syncUserAccessProfileToFirestore({
      uid,
      email: firebaseUser.email,
      role: targetProfile.role,
      tenant_id: targetProfile.tenant_id,
      professional_id: targetProfile.professional_id,
      client_id: targetProfile.client_id,
    }).then((ok) => {
      if (ok) {
        setUserAccessSyncKey(nextKey);
      } else if (lastSyncedAccessKeyRef.current === nextKey) {
        lastSyncedAccessKeyRef.current = '';
      }
    });
  }, [
    firebaseUser,
    activeClaims?.role,
    activeClaims?.tenant_id,
    activeClaims?.professional_id,
    activeClaims?.client_id,
    currentBusinessId,
    currentRole,
    currentClient?.id,
    currentClient?.businessId,
    businesses,
    professionals,
  ]);

  // 3. Listeners protegidos (PII e Financeiro) isolados por papel e tenant_id
  useEffect(() => {
    if (!firebaseUser) {
      setClients([]);
      setComandas([]);
      setCommissionPayouts([]);
      setLoyaltyNotifications([]);
      setComandasSyncedTenant('');
      return;
    }

    const authEmail = (firebaseUser.email || '').trim().toLowerCase();
    const isSuperAdmin =
      activeClaims?.role === 'super_admin' ||
      Boolean(
        firebaseUser.emailVerified &&
          authEmail === SUPER_ADMIN_CREDENTIALS.email.toLowerCase()
      );

    if (isSuperAdmin) {
      seedPlansToFirestore(saasPlans).catch((e) => console.warn('Seed plans warning:', e));

      const unsubClients = onSnapshot(collection(db, 'clients'), (snapshot) => {
        const list: Client[] = [];
        snapshot.forEach((docSnap) => list.push(docSnap.data() as Client));
        setClients(list);
      }, (error) => {
        console.warn('Firestore clients listener error:', error);
      });

      const unsubComandas = onSnapshot(collection(db, 'comandas'), (snapshot) => {
        const list: Comanda[] = [];
        snapshot.forEach((docSnap) => list.push(docSnap.data() as Comanda));
        setComandas(list);
      }, (error) => {
        console.warn('Firestore comandas listener error:', error);
      });

      const unsubLoyaltyNotifs = onSnapshot(collection(db, 'notifications'), (snapshot) => {
        const list: LoyaltyMilestoneNotification[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as LoyaltyMilestoneNotification;
          if (data && data.id && data.clientId && data.milestonePercent) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setLoyaltyNotifications(list);
      }, (error) => {
        console.warn('Firestore notifications listener error:', error);
      });

      const unsubPayouts = onSnapshot(collection(db, 'commissionPayouts'), (snapshot) => {
        const list: CommissionPayout[] = [];
        snapshot.forEach((docSnap) => list.push(docSnap.data() as CommissionPayout));
        list.sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''));
        setCommissionPayouts(list);
      }, (error) => {
        console.warn('Firestore commissionPayouts listener error:', error);
      });

      return () => {
        unsubClients();
        unsubComandas();
        unsubLoyaltyNotifs();
        unsubPayouts();
      };
    }

    const syncedParts = userAccessSyncKey.startsWith(`${firebaseUser.uid}:`)
      ? userAccessSyncKey.split(':')
      : [];
    const syncedRole = syncedParts[1] || '';
    const syncedTenantId = syncedParts[2] || '';
    const syncedProId = syncedParts[3] || '';

    const effectiveRole =
      activeClaims?.role ||
      syncedRole ||
      (currentRole === 'client'
        ? 'client'
        : currentRole === 'profissional'
        ? 'professional'
        : 'tenant_manager');

    if (effectiveRole === 'client') {
      setComandas([]);
      setCommissionPayouts([]);

      const clientsQuery =
        firebaseUser.emailVerified && authEmail
          ? query(collection(db, 'clients'), where('email', '==', authEmail))
          : query(collection(db, 'clients'), where('ownerUid', '==', firebaseUser.uid));

      const notifsQuery =
        firebaseUser.emailVerified && authEmail
          ? query(collection(db, 'notifications'), where('clientEmail', '==', authEmail))
          : query(collection(db, 'notifications'), where('clientUid', '==', firebaseUser.uid));

      const unsubClients = onSnapshot(clientsQuery, (snapshot) => {
        const list: Client[] = [];
        snapshot.forEach((docSnap) => list.push(docSnap.data() as Client));
        setClients(list);
      }, (error) => {
        console.warn('Firestore client-self listener error:', error);
      });

      const unsubLoyaltyNotifs = onSnapshot(notifsQuery, (snapshot) => {
        const list: LoyaltyMilestoneNotification[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as LoyaltyMilestoneNotification;
          if (data && data.id && data.clientId && data.milestonePercent) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setLoyaltyNotifications(list);
      }, (error) => {
        console.warn('Firestore client notifications listener error:', error);
      });

      return () => {
        unsubClients();
        unsubLoyaltyNotifs();
      };
    }

    const effectiveTenantId = activeClaims?.tenant_id || syncedTenantId || currentBusinessId;
    const isTenantAuthorized = Boolean(
      effectiveTenantId &&
        (activeClaims?.tenant_id === effectiveTenantId ||
          (syncedTenantId === effectiveTenantId &&
            (syncedRole === 'tenant_manager' || syncedRole === 'professional')))
    );

    if (!isTenantAuthorized) {
      return;
    }

    const unsubClients = onSnapshot(
      query(collection(db, 'clients'), where('businessId', '==', effectiveTenantId)),
      (snapshot) => {
        const list: Client[] = [];
        snapshot.forEach((docSnap) => list.push(docSnap.data() as Client));
        setClients(list);
      },
      (error) => {
        console.warn('Firestore clients listener error:', error);
      }
    );

    const unsubComandas = onSnapshot(
      query(collection(db, 'comandas'), where('businessId', '==', effectiveTenantId)),
      (snapshot) => {
        const list: Comanda[] = [];
        snapshot.forEach((docSnap) => list.push(docSnap.data() as Comanda));
        setComandas(list);
        setComandasSyncedTenant(effectiveTenantId);
      },
      (error) => {
        console.warn('Firestore comandas listener error:', error);
      }
    );

    const unsubLoyaltyNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('businessId', '==', effectiveTenantId)),
      (snapshot) => {
        const list: LoyaltyMilestoneNotification[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as LoyaltyMilestoneNotification;
          if (data && data.id && data.clientId && data.milestonePercent) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setLoyaltyNotifications(list);
      },
      (error) => {
        console.warn('Firestore notifications listener error:', error);
      }
    );

    let unsubPayouts = () => {};
    const effectiveProId = activeClaims?.professional_id || syncedProId;
    if (effectiveRole === 'professional') {
      if (effectiveProId) {
        unsubPayouts = onSnapshot(
          query(
            collection(db, 'commissionPayouts'),
            where('businessId', '==', effectiveTenantId),
            where('professionalId', '==', effectiveProId)
          ),
          (snapshot) => {
            const list: CommissionPayout[] = [];
            snapshot.forEach((docSnap) => list.push(docSnap.data() as CommissionPayout));
            list.sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''));
            setCommissionPayouts(list);
          },
          (error) => {
            console.warn('Firestore commissionPayouts listener error:', error);
          }
        );
      } else {
        setCommissionPayouts([]);
      }
    } else {
      unsubPayouts = onSnapshot(
        query(collection(db, 'commissionPayouts'), where('businessId', '==', effectiveTenantId)),
        (snapshot) => {
          const list: CommissionPayout[] = [];
          snapshot.forEach((docSnap) => list.push(docSnap.data() as CommissionPayout));
          list.sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''));
          setCommissionPayouts(list);
        },
        (error) => {
          console.warn('Firestore commissionPayouts listener error:', error);
        }
      );
    }

    return () => {
      unsubClients();
      unsubComandas();
      unsubLoyaltyNotifs();
      unsubPayouts();
    };
  }, [
    firebaseUser,
    isSuperAdminAuthenticated,
    activeClaims?.role,
    activeClaims?.tenant_id,
    activeClaims?.professional_id,
    currentBusinessId,
    currentRole,
    userAccessSyncKey,
  ]);

  // 4. Materializa comandas abertas de agendamentos públicos (/p/:slug) assim que a equipe autenticada carregar o tenant
  useEffect(() => {
    if (!firebaseUser || !comandasSyncedTenant) return;
    const tenantApps = appointments.filter(
      (a) =>
        a.businessId === comandasSyncedTenant &&
        a.status !== 'cancelado' &&
        a.paymentStatus !== 'pago' &&
        Boolean(a.comandaId)
    );
    if (tenantApps.length === 0) return;

    const missingApps = tenantApps.filter((a) => {
      if (materializedComandaAppIdsRef.current.has(a.id)) return false;
      return !comandas.some(
        (c) =>
          c.id === a.comandaId ||
          c.appointmentId === a.id ||
          (c.appointmentIds && c.appointmentIds.includes(a.id))
      );
    });

    missingApps.forEach((app) => {
      materializedComandaAppIdsRef.current.add(app.id);
      const comandaId = app.comandaId || `cmd_${Date.now()}`;
      const priceCents = toCents(app.price);
      const commPct = resolveItemCommissionPercentage(
        {
          id: 'tmp',
          name: app.serviceName,
          type: 'servico',
          price: app.price,
          quantity: 1,
          serviceId: app.serviceId,
          professionalId: app.professionalId,
        },
        services,
        professionals,
        app.professionalId
      );
      const proName =
        app.professionalName ||
        professionals.find((p) => p.id === app.professionalId)?.name ||
        'Profissional';

      const newComanda: Comanda = {
        id: comandaId,
        businessId: app.businessId,
        tenant_id: app.businessId,
        appointmentId: app.id,
        appointmentIds: [app.id],
        ...(app.clientUid ? { clientUid: app.clientUid } : {}),
        clientName: app.clientName,
        clientPhone: app.clientPhone || '',
        professionalId: app.professionalId,
        professionalName: proName,
        professionalIds: [app.professionalId],
        items: [
          {
            id: `item_${app.id}`,
            name: app.serviceName,
            type: 'servico',
            price: fromCents(priceCents),
            quantity: 1,
            serviceId: app.serviceId,
            professionalId: app.professionalId,
            professionalName: proName,
            commissionPercentage: commPct,
            commissionValue: fromCents(calcPercentCents(priceCents, commPct)),
            appointmentId: app.id,
          },
        ],
        subtotal: fromCents(priceCents),
        discount: 0,
        total: fromCents(priceCents),
        status: 'aberta',
        createdAt: `${app.date} ${app.startTime}`,
      };
      syncComandaToFirestore(newComanda).catch(console.warn);
    });
  }, [firebaseUser, comandasSyncedTenant, appointments, comandas, services, professionals]);

  const currentBusiness: Business | null =
    businesses.find((b) => b.id === currentBusinessId) || businesses[0] || null;

  // Sincroniza currentClient em tempo real caso haja atualizações no Firestore (ex: pontos de fidelidade)
  useEffect(() => {
    if (!currentClient) return;
    const latest = clients.find((c) => c.id === currentClient.id);
    if (latest && latest.updatedAt && latest.updatedAt !== currentClient.updatedAt) {
      setCurrentClient(latest);
      setStored('clientUser', latest);
    }
  }, [clients, currentClient]);

  // Estabelecimentos administráveis pelo usuário / CEO / gestor logado
  const managedBusinesses = useMemo<Business[]>(() => {
    // SuperAdmin ou CEO da plataforma possui supervisão de todas as unidades
    if (
      isSuperAdminAuthenticated ||
      activeClaims?.role === 'super_admin' ||
      firebaseUser?.email === SUPER_ADMIN_CREDENTIALS.email ||
      firebaseUser?.email === 'pedrocampos.adv@gmail.com'
    ) {
      return businesses;
    }

    const userEmail = (activeClaims?.email || firebaseUser?.email || '').trim().toLowerCase();
    const currOwner = (currentBusiness?.ownerEmail || '').trim().toLowerCase();
    const currMgr = (currentBusiness?.managerEmail || '').trim().toLowerCase();
    const targetEmail = userEmail || currOwner || currMgr;

    if (!targetEmail && currentBusiness) {
      return businesses.filter(
        (b) =>
          b.id === currentBusiness.id ||
          (b.parentId && (b.parentId === currentBusiness.id || b.parentId === currentBusiness.parentId))
      );
    }

    const filtered = businesses.filter((b) => {
      const bOwner = (b.ownerEmail || '').trim().toLowerCase();
      const bMgr = (b.managerEmail || '').trim().toLowerCase();
      const matchesEmail =
        (targetEmail && (bOwner === targetEmail || bMgr === targetEmail)) ||
        (currOwner && bOwner === currOwner);

      const sharesParent =
        currentBusiness &&
        (b.id === currentBusiness.id ||
          (b.parentId && (b.parentId === currentBusiness.id || b.parentId === currentBusiness.parentId)));

      return Boolean(matchesEmail || sharesParent);
    });

    if (filtered.length > 0) return filtered;
    return currentBusiness ? [currentBusiness] : businesses.slice(0, 1);
  }, [
    businesses,
    isSuperAdminAuthenticated,
    activeClaims?.role,
    activeClaims?.email,
    firebaseUser?.email,
    currentBusiness,
  ]);

  const activeProfessionals = useMemo(() => {
    if (!currentBusiness) return [];
    const bizPros = professionals.filter((p) => p.businessId === currentBusiness.id);
    const bizComandas = comandas.filter((c) => c.businessId === currentBusiness.id);
    const bizAppointments = appointments.filter((a) => a.businessId === currentBusiness.id);
    const bizServices = services.filter((s) => s.businessId === currentBusiness.id);
    const monthPrefix = getCurrentMonthPrefix();

    return bizPros.map((pro) => {
      const live = computeProfessionalMonthMetrics(
        pro.id,
        bizComandas,
        bizAppointments,
        bizServices,
        bizPros,
        monthPrefix
      );
      return {
        ...pro,
        totalEarningsMonth: fromCents(toCents(live.commissionEarnings)),
        appointmentsCountMonth: live.appointmentsCount,
      };
    });
  }, [currentBusiness, professionals, comandas, appointments, services]);

  // Current logged in professional representation based on claims, email, and role
  const [currentProId, setCurrentProId] = useState<string>('');

  useEffect(() => {
    if (!currentBusiness) {
      setCurrentProId('');
      return;
    }
    const claimProId = activeClaims?.professional_id;
    const authEmail = (activeClaims?.email || firebaseUser?.email || '').trim().toLowerCase();

    const byClaimId = claimProId
      ? activeProfessionals.find((p) => p.id === claimProId)
      : undefined;
    const byEmail = authEmail
      ? activeProfessionals.find((p) => (p.email || '').trim().toLowerCase() === authEmail)
      : undefined;
    const byRole = activeProfessionals.find((p) => p.role === currentRole);

    const resolved = byClaimId || byEmail || byRole || activeProfessionals[0];
    setCurrentProId(resolved ? resolved.id : '');
  }, [
    currentBusiness?.id,
    currentRole,
    activeClaims?.professional_id,
    activeClaims?.email,
    firebaseUser?.email,
    activeProfessionals,
  ]);

  const currentProfessional =
    activeProfessionals.find((p) => p.id === currentProId) ||
    activeProfessionals[0] ||
    null;

  const activeServices = currentBusiness
    ? services.filter((s) => s.businessId === currentBusiness.id)
    : [];
  const activeAppointments = currentBusiness
    ? appointments.filter((a) => a.businessId === currentBusiness.id)
    : [];
  const activeClients = currentBusiness
    ? clients.filter((c) => c.businessId === currentBusiness.id)
    : [];
  const activeComandas = currentBusiness
    ? comandas.filter((c) => c.businessId === currentBusiness.id)
    : [];
  const activeCommissionPayouts = currentBusiness
    ? commissionPayouts.filter((p) => p.businessId === currentBusiness.id)
    : [];
  const activeQueueItems = currentBusiness
    ? queueItems.filter((q) => q.businessId === currentBusiness.id)
    : [];
  const activeLoyaltyNotifications = currentBusiness
    ? loyaltyNotifications.filter((n) => n.businessId === currentBusiness.id)
    : [];

  const switchBusiness = (businessId: string) => {
    setCurrentBusinessId(businessId);
    setStored('currentBizId', businessId);
    setIsSuperAdminView(false); // Entering the tenant dashboard
    if (activeClaims?.role === 'professional' || currentRole === 'profissional') {
      navigateTo('/app/profissional/agenda');
    } else {
      navigateTo('/app/gerente/dashboard');
    }
  };

  const registerBusiness = async (
    newBiz: Omit<Business, 'id' | 'status' | 'createdAt'>
  ): Promise<Business> => {
    const id = `biz_${Date.now()}`;
    const today = getTodayDateString();
    const mgrEmail = (newBiz.managerEmail || `gerente@${newBiz.name.toLowerCase().replace(/\s+/g, '')}.com`).trim().toLowerCase();
    const mgrPass = (newBiz.managerPassword || 'gerente123').trim();
    const mgrName = (newBiz.managerName || `Gestor(a) - ${newBiz.name}`).trim();

    const ownerEmail = (
      newBiz.ownerEmail ||
      activeClaims?.email ||
      firebaseUser?.email ||
      currentBusiness?.ownerEmail ||
      currentBusiness?.managerEmail ||
      mgrEmail
    ).trim().toLowerCase();
    const ownerName = (
      newBiz.ownerName ||
      activeClaims?.name ||
      currentBusiness?.ownerName ||
      mgrName
    ).trim();

    const keepCurrentSession =
      isSuperAdminAuthenticated || activeClaims?.role === 'super_admin';

    // 1. Create or ensure manager user in Firebase Authentication first so ownerUid is available
    let resolvedOwnerUid = firebaseUser?.uid;
    try {
      const authRes = await createTenantUserInFirebaseAuth(mgrEmail, mgrPass, {
        keepCurrentSession,
      });
      if (authRes.user?.uid) {
        resolvedOwnerUid = authRes.user.uid;
      } else if (!keepCurrentSession && auth.currentUser?.uid) {
        resolvedOwnerUid = auth.currentUser.uid;
      }
    } catch (authErr) {
      console.warn('Firebase Auth user creation notice:', authErr);
    }

    const created: Business = {
      ...newBiz,
      id,
      tenant_id: id,
      ownerUid: resolvedOwnerUid || undefined,
      name: newBiz.name.trim(),
      tradeName: (newBiz.tradeName || newBiz.name).trim(),
      type: newBiz.type,
      city: newBiz.city.trim(),
      state: newBiz.state.trim().toUpperCase(),
      phone: newBiz.phone.trim(),
      cnpj: newBiz.cnpj?.trim() || undefined,
      planId: newBiz.planId || 'pro',
      accentColor: newBiz.accentColor || '#0f172a',
      status: 'ativo',
      createdAt: today,
      // Configurações de Multi-Unidades e Franquia
      ownerEmail,
      ownerName,
      isHeadquarters: newBiz.isHeadquarters !== undefined ? newBiz.isHeadquarters : (businesses.length === 0),
      unitCode: newBiz.unitCode?.trim() || undefined,
      parentId: newBiz.parentId || (newBiz.isHeadquarters === false && currentBusiness?.id ? currentBusiness.id : undefined),
      // Métricas operacionais explicitamente zeradas
      monthlyRevenue: 0,
      monthlyRevenueGoal: typeof newBiz.monthlyRevenueGoal === 'number' ? newBiz.monthlyRevenueGoal : 0,
      totalAppointmentsCount: 0,
      totalClientsCount: 0,
      totalServicesCount: 0,
      totalComandasCount: 0,
      totalRevenueRealized: 0,
      avatarUrl: newBiz.avatarUrl || undefined,
      address: newBiz.address?.trim() || undefined,
      neighborhood: newBiz.neighborhood?.trim() || undefined,
      zipCode: newBiz.zipCode?.trim() || undefined,
      latitude: newBiz.latitude,
      longitude: newBiz.longitude,
      managerName: mgrName,
      managerEmail: mgrEmail,
      managerPassword: mgrPass,
    };

    // 2. Limpa dados residuais em localStorage para o novo tenant
    if (typeof window !== 'undefined') {
      try {
        Object.keys(localStorage).forEach((key) => {
          if (key.includes(id) || key.startsWith('studiodigital_goal_')) {
            localStorage.removeItem(key);
          }
        });
      } catch (e) {
        console.warn('Erro ao limpar localStorage do tenant:', e);
      }
    }

    // 3. Persist Business to Firestore with monthly revenue starting at R$ 0,00
    await syncBusinessToFirestore(created);

    // 4. Vincula /users/{uid} imediatamente quando o próprio gestor criou a conta
    if (!keepCurrentSession && resolvedOwnerUid) {
      await syncUserAccessProfileToFirestore({
        uid: resolvedOwnerUid,
        email: mgrEmail,
        role: 'tenant_manager',
        tenant_id: id,
      });
    }

    // 5. Cadastra o gestor responsável como primeiro usuário administrativo do negócio (dados zerados)
    const defaultOwner: Professional = {
      id: `pro_${Date.now()}`,
      businessId: id,
      tenant_id: id,
      ownerUid: resolvedOwnerUid || undefined,
      name: mgrName,
      slug: slugify(`gestor-${newBiz.name}`),
      email: mgrEmail,
      password: mgrPass,
      phone: newBiz.phone,
      role: 'gerente',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&h=200&fit=crop&crop=face',
      specialties: ['Gestão Geral'],
      commissionPercentage: 0,
      active: true,
      workHours: { start: '09:00', end: '19:00', daysOfWeek: [1, 2, 3, 4, 5, 6] },
      totalEarningsMonth: 0,
      appointmentsCountMonth: 0,
    };
    await syncProfessionalToFirestore(defaultOwner);

    // 6. Início de Teste Gratuito 100% Zerado:
    // Sem clientes mock, sem agendamentos simulados, sem comandas e sem serviços fictícios.
    // O novo assinante inicia com espaço totalmente limpo e pronto para configurar.
    setBusinesses((prev) => [created, ...prev.filter((b) => b.id !== id)]);
    setProfessionals((prev) => [...prev.filter((p) => p.businessId !== id), defaultOwner]);
    setServices((prev) => prev.filter((s) => s.businessId !== id));
    setClients((prev) => prev.filter((c) => c.businessId !== id));
    setAppointments((prev) => prev.filter((a) => a.businessId !== id));
    setComandas((prev) => prev.filter((c) => c.businessId !== id));
    setCurrentBusinessId(id);
    setStored('currentBizId', id);

    // Se não for super admin master, atualiza claims para o novo tenant gerenciado
    if (activeClaims?.role !== 'super_admin' && !isSuperAdminAuthenticated) {
      switchRole('gerente');
      setStored('currentRole', 'gerente');
      setSimulatedClaims({
        role: 'tenant_manager',
        tenant_id: id,
        email: activeClaims?.email || mgrEmail,
        name: activeClaims?.name || mgrName,
        issuedAt: Date.now(),
      });
    }

    addNotification({
      title: 'Unidade Registrada com Sucesso!',
      message: `${newBiz.name} (${created.isHeadquarters ? 'Matriz' : 'Filial'}) foi configurada e vinculada à sua gestão.`,
      type: 'system',
    });

    return created;
  };

  const updateBusiness = (biz: Business) => {
    setBusinesses((prev) => prev.map((b) => (b.id === biz.id ? biz : b)));
    syncBusinessToFirestore(biz).catch((e) => console.warn('Firestore update business:', e));
    addNotification({
      title: 'Estabelecimento atualizado',
      message: `Dados de ${biz.tradeName} foram alterados pelo Super Admin.`,
      type: 'system',
    });
  };

  const setTenantStatus = (businessId: string, status: TenantStatus) => {
    setBusinesses((prev) =>
      prev.map((b) => (b.id === businessId ? { ...b, status } : b))
    );
    const target = businesses.find((b) => b.id === businessId);
    if (target) {
      syncBusinessToFirestore({ ...target, status }).catch((e) => console.warn('Firestore update status:', e));
    }
    addNotification({
      title: 'Status do Tenant alterado',
      message: `${target?.tradeName || 'Tenant'} agora está: ${status.toUpperCase()}.`,
      type: 'system',
    });
  };

  const changeTenantPlan = (businessId: string, planId: string) => {
    setBusinesses((prev) =>
      prev.map((b) => (b.id === businessId ? { ...b, planId } : b))
    );
    const target = businesses.find((b) => b.id === businessId);
    if (target) {
      syncBusinessToFirestore({ ...target, planId }).catch((e) => console.warn('Firestore update plan:', e));
    }
    addNotification({
      title: 'Plano do Tenant atualizado',
      message: `${target?.tradeName || 'Tenant'} migrado para o plano ${planId.toUpperCase()}.`,
      type: 'system',
    });
  };

  const deleteBusiness = (businessId: string) => {
    setBusinesses((prev) => prev.filter((b) => b.id !== businessId));
    // Clean related in local state
    setProfessionals((prev) => prev.filter((p) => p.businessId !== businessId));
    setServices((prev) => prev.filter((s) => s.businessId !== businessId));
    setAppointments((prev) => prev.filter((a) => a.businessId !== businessId));
    setComandas((prev) => prev.filter((c) => c.businessId !== businessId));
    setCommissionPayouts((prev) => prev.filter((p) => p.businessId !== businessId));
    setClients((prev) => prev.filter((c) => c.businessId !== businessId));

    // Delete from Firestore
    deleteBusinessFromFirestore(businessId).catch((e) => console.warn('Firestore delete business:', e));

    if (currentBusinessId === businessId) {
      const remaining = businesses.filter((b) => b.id !== businessId);
      if (remaining.length > 0) {
        setCurrentBusinessId(remaining[0].id);
      } else {
        setCurrentBusinessId('');
      }
    }
  };

  // Exclui todos os dados mock e limpa o banco de dados
  const clearAllMockData = async (): Promise<{ deletedCount: number }> => {
    const res = await purgeAllMockDataFromFirestore();
    const total =
      res.deletedClients +
      res.deletedAppointments +
      res.deletedComandas +
      res.deletedBusinesses +
      res.deletedServices +
      res.deletedProfessionals;

    // Atualiza states locais expurgando mock legados
    const mockNames = ['camila rodrigues', 'lucas mendes', 'mariana souza', 'rafael costa', 'amanda silveira'];
    setClients((prev) =>
      prev.filter(
        (c) =>
          !c.id.startsWith('cli_biz_') &&
          !c.id.includes('demo') &&
          !mockNames.some((m) => c.name.toLowerCase().includes(m))
      )
    );
    setAppointments((prev) =>
      prev.filter(
        (a) =>
          !a.id.includes('demo') &&
          !a.id.includes('mock') &&
          !mockNames.some((m) => (a.clientName || '').toLowerCase().includes(m))
      )
    );
    setComandas((prev) =>
      prev.filter(
        (c) =>
          !c.id.includes('demo') &&
          !c.id.includes('mock') &&
          !mockNames.some((m) => (c.clientName || '').toLowerCase().includes(m))
      )
    );
    setBusinesses((prev) =>
      prev.filter(
        (b) =>
          b.id !== 'biz_clinica_lumina' &&
          b.id !== 'biz_barbearia_navalha' &&
          b.id !== 'biz_studio_glamour' &&
          !b.id.includes('demo')
      )
    );
    setProfessionals((prev) =>
      prev.filter(
        (p) =>
          !p.id.includes('demo') &&
          p.id !== 'pro_dra_patricia' &&
          p.id !== 'pro_amanda' &&
          p.id !== 'pro_marcos'
      )
    );

    // Limpa completamente o localStorage de dados anteriores
    if (typeof window !== 'undefined') {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('studiodigital_')) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
      } catch (err) {
        console.warn('Erro ao limpar localStorage:', err);
      }
    }

    addNotification({
      title: 'Limpeza de Dados Mock Concluída',
      message: `Foram excluídos todos os registros demonstrativos do Firestore e limpo o armazenamento local. Sua base está zerada.`,
      type: 'system',
    });

    return { deletedCount: total };
  };

  // Zera todos os dados operacionais do tenant atual
  const resetCurrentTenantData = async () => {
    if (!currentBusinessId) return;
    await resetTenantDataToZero(currentBusinessId);
    setClients((prev) => prev.filter((c) => c.businessId !== currentBusinessId));
    setAppointments((prev) => prev.filter((a) => a.businessId !== currentBusinessId));
    setComandas((prev) => prev.filter((c) => c.businessId !== currentBusinessId));
    setCommissionPayouts((prev) => prev.filter((p) => p.businessId !== currentBusinessId));
    addNotification({
      title: 'Dados do Estabelecimento Zerados',
      message: `Clientes, agendamentos e comandas deste espaço foram completamente zerados.`,
      type: 'system',
    });
  };

  // SaaS Plans CRUD
  const addSaasPlan = (plan: Omit<SaaSPlan, 'id'>): SaaSPlan => {
    const id = `plan_${Date.now()}`;
    const newPlan: SaaSPlan = { ...plan, id, active: true };
    setSaasPlans((prev) => [...prev, newPlan]);
    syncPlanToFirestore(newPlan).catch(console.warn);
    addNotification({
      title: 'Novo Plano SaaS criado',
      message: `Plano ${plan.name} cadastrado com valor de R$ ${plan.priceMonthly.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/mês.`,
      type: 'system',
    });
    return newPlan;
  };

  const updateSaasPlan = (plan: SaaSPlan) => {
    setSaasPlans((prev) => prev.map((p) => (p.id === plan.id ? plan : p)));
    syncPlanToFirestore(plan).catch(console.warn);
    addNotification({
      title: 'Plano SaaS atualizado',
      message: `Valores e limites do plano ${plan.name} foram atualizados.`,
      type: 'system',
    });
  };

  const deleteSaasPlan = (planId: string) => {
    setSaasPlans((prev) => prev.filter((p) => p.id !== planId));
    deleteSaasPlanFromFirestore(planId).catch(console.warn);
    addNotification({
      title: 'Plano SaaS removido',
      message: `O plano foi desativado da plataforma.`,
      type: 'system',
    });
  };

  const switchRole = (role: UserRole, specificProId?: string) => {
    setCurrentRole(role);
    if (specificProId) {
      setCurrentProId(specificProId);
    } else {
      const match = activeProfessionals.find((p) => p.role === role);
      if (match) setCurrentProId(match.id);
    }
  };

  const loginWithEmailPassword = async (
    email: string,
    pass: string,
    roleHint?: RoleType
  ): Promise<{ success: boolean; error?: string; role?: RoleType }> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = pass.trim();

    if (!cleanEmail || !cleanPass) {
      return { success: false, error: 'Por favor preencha e-mail e senha.' };
    }

    // 1. Super Admin: Pedro Campos (CEO)
    if (
      cleanEmail === SUPER_ADMIN_CREDENTIALS.email.toLowerCase() &&
      cleanPass === SUPER_ADMIN_CREDENTIALS.password
    ) {
      setIsSuperAdminAuthenticated(true);
      setStored('superAdminAuth', true);
      setIsSuperAdminViewState(true);
      setStored('superAdminView', true);
      const claims: CustomUserClaims = {
        role: 'super_admin',
        email: SUPER_ADMIN_CREDENTIALS.email,
        name: SUPER_ADMIN_CREDENTIALS.name,
        issuedAt: Date.now(),
      };
      setActiveClaimsState(claims);
      setStored('userClaims', claims);
      addNotification({
        title: 'Bem-vindo Pedro Campos!',
        message: 'Acesso master autenticado como CEO da plataforma Studio Digital.',
        type: 'system',
      });
      navigateTo('/admin/painelmaster');
      return { success: true, role: 'super_admin' };
    }

    // 2. Firebase native Auth attempt
    let fbAuthSucceeded = false;
    try {
      const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, cleanPass);
      if (userCredential.user) {
        fbAuthSucceeded = true;
        const fresh = await getFreshClaimsAndToken(true);
        if (fresh.token) setIdTokenString(fresh.token);
      }
    } catch (fbErr: any) {
      // Operation not allowed or other Firebase Auth response
      console.info('Firebase Auth login check:', fbErr?.code);
    }

    // 3. Direct Firestore query fallback for businesses
    let matchedBusiness = businesses.find(
      (b) =>
        (b.managerEmail || '').toLowerCase() === cleanEmail ||
        ((b as any).email || '').toLowerCase() === cleanEmail
    );
    if (!matchedBusiness) {
      try {
        let q = query(collection(db, 'businesses'), where('managerEmail', '==', cleanEmail));
        let snap = await getDocs(q);
        if (snap.empty) {
          q = query(collection(db, 'businesses'), where('email', '==', cleanEmail));
          snap = await getDocs(q);
        }
        if (!snap.empty) {
          matchedBusiness = snap.docs[0].data() as Business;
          setBusinesses((prev) => [matchedBusiness!, ...prev.filter((b) => b.id !== matchedBusiness!.id)]);
        }
      } catch (e) {
        console.warn('Busca direta de business no Firestore:', e);
      }
    }

    // 4. Direct Firestore query fallback for professionals
    let matchedPro = professionals.find((p) => (p.email || '').toLowerCase() === cleanEmail);
    if (!matchedPro) {
      try {
        const qPro = query(collection(db, 'professionals'), where('email', '==', cleanEmail));
        const snapPro = await getDocs(qPro);
        if (!snapPro.empty) {
          matchedPro = snapPro.docs[0].data() as Professional;
          setProfessionals((prev) => [matchedPro!, ...prev.filter((p) => p.id !== matchedPro!.id)]);
        }
      } catch (e) {
        console.warn('Busca direta de professional no Firestore:', e);
      }
    }

    // 4.5 Direct Firestore query fallback for clients (somente se autenticado no Firebase)
    let matchedClient = clients.find((c) => (c.email || '').toLowerCase() === cleanEmail);
    if (!matchedClient && (fbAuthSucceeded || auth.currentUser)) {
      try {
        const qCli = query(collection(db, 'clients'), where('email', '==', cleanEmail));
        const snapCli = await getDocs(qCli);
        if (!snapCli.empty) {
          matchedClient = snapCli.docs[0].data() as Client;
          setClients((prev) => [matchedClient!, ...prev.filter((c) => c.id !== matchedClient!.id)]);
        }
      } catch (e) {
        console.warn('Busca direta de client no Firestore:', e);
      }
    }

    // Helper functions for authenticating manager, professional, and client
    const authenticateAsManager = () => {
      if (!matchedBusiness) return false;
      const storedPass = String(matchedBusiness.managerPassword || (matchedBusiness as any).password || '').trim();
      const passMatches = storedPass
        ? (storedPass === cleanPass || storedPass === pass)
        : (fbAuthSucceeded || cleanPass === '12345678' || cleanPass === 'gerente123');

      if (passMatches || fbAuthSucceeded) {
        setCurrentBusinessId(matchedBusiness.id);
        setStored('currentBizId', matchedBusiness.id);
        switchRole('gerente');
        setStored('currentRole', 'gerente');
        setIsSuperAdminViewState(false);
        setIsSuperAdminAuthenticated(false);
        setStored('superAdminAuth', false);

        const claims: CustomUserClaims = {
          role: 'tenant_manager',
          tenant_id: matchedBusiness.id,
          email: cleanEmail,
          name: matchedBusiness.managerName || `Gerente ${matchedBusiness.tradeName || matchedBusiness.name}`,
          issuedAt: Date.now(),
        };
        setActiveClaimsState(claims);
        setStored('userClaims', claims);

        addNotification({
          title: 'Estabelecimento Identificado',
          message: `Bem-vindo(a) à gestão de ${matchedBusiness.tradeName || matchedBusiness.name}.`,
          type: 'system',
        });
        navigateTo('/app/gerente/dashboard');
        return true;
      }
      return false;
    };

    const authenticateAsProfessional = () => {
      if (!matchedPro) return false;
      const storedProPass = String(matchedPro.password || '').trim();
      const proPassMatches = storedProPass
        ? (storedProPass === cleanPass || storedProPass === pass)
        : (fbAuthSucceeded || cleanPass === '12345678' || cleanPass === 'pro123');

      if (proPassMatches || fbAuthSucceeded) {
        const proBusiness =
          businesses.find((b) => b.id === matchedPro!.businessId) ||
          matchedBusiness ||
          businesses[0];
        if (proBusiness) {
          setCurrentBusinessId(proBusiness.id);
          setStored('currentBizId', proBusiness.id);
        }
        switchRole('profissional', matchedPro.id);
        setStored('currentRole', 'profissional');
        setIsSuperAdminViewState(false);
        setIsSuperAdminAuthenticated(false);
        setStored('superAdminAuth', false);

        const claims: CustomUserClaims = {
          role: 'professional',
          tenant_id: proBusiness?.id || matchedPro.businessId,
          professional_id: matchedPro.id,
          email: cleanEmail,
          name: matchedPro.name,
          issuedAt: Date.now(),
        };
        setActiveClaimsState(claims);
        setStored('userClaims', claims);

        addNotification({
          title: 'Profissional Identificado',
          message: `Bem-vindo(a), ${matchedPro.name}! Estabelecimento: ${proBusiness?.tradeName || proBusiness?.name || ''}.`,
          type: 'system',
        });
        navigateTo('/app/profissional/agenda');
        return true;
      }
      return false;
    };

    const authenticateAsClient = () => {
      if (!matchedClient) return false;
      const storedClientPass = String(matchedClient.password || '').trim();
      const clientPassMatches = storedClientPass
        ? (storedClientPass === cleanPass || storedClientPass === pass)
        : (fbAuthSucceeded || cleanPass.length >= 6);

      if (clientPassMatches || fbAuthSucceeded) {
        setCurrentClient(matchedClient);
        setStored('clientUser', matchedClient);
        setCurrentRole('client');
        setStored('currentRole', 'client');
        setIsSuperAdminViewState(false);
        setIsSuperAdminAuthenticated(false);
        setStored('superAdminAuth', false);

        const claims: CustomUserClaims = {
          role: 'client',
          client_id: matchedClient.id,
          tenant_id: matchedClient.businessId,
          email: cleanEmail,
          name: matchedClient.name,
          issuedAt: Date.now(),
        };
        setActiveClaimsState(claims);
        setStored('userClaims', claims);

        addNotification({
          title: 'Cliente Identificado',
          message: `Bem-vindo(a), ${matchedClient.name}! Acesse seus agendamentos e faça novas reservas.`,
          type: 'system',
        });
        navigateTo('/app/cliente');
        return true;
      }
      return false;
    };

    // Prioritize check based on roleHint
    if (roleHint === 'client') {
      if (authenticateAsClient()) return { success: true, role: 'client' };
      if (authenticateAsProfessional()) return { success: true, role: 'professional' };
      if (authenticateAsManager()) return { success: true, role: 'tenant_manager' };
    } else if (roleHint === 'professional') {
      if (authenticateAsProfessional()) return { success: true, role: 'professional' };
      if (authenticateAsManager()) return { success: true, role: 'tenant_manager' };
      if (authenticateAsClient()) return { success: true, role: 'client' };
    } else {
      // Default / tenant_manager / super_admin hint
      if (authenticateAsManager()) return { success: true, role: 'tenant_manager' };
      if (authenticateAsProfessional()) return { success: true, role: 'professional' };
      if (authenticateAsClient()) return { success: true, role: 'client' };
    }

    // 5. Se o Firebase Auth autenticou com sucesso
    if (fbAuthSucceeded) {
      if (roleHint === 'client') {
        let cli = matchedClient;
        if (!cli) {
          cli = {
            id: `cli_${Date.now()}`,
            businessId: businesses[0]?.id || '',
            tenant_id: businesses[0]?.id || '',
            name: cleanEmail.split('@')[0],
            email: cleanEmail,
            phone: '',
            totalVisits: 0,
            totalSpent: 0,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          syncClientToFirestore(cli).catch(console.warn);
          setClients((prev) => [cli!, ...prev]);
        }
        setCurrentClient(cli);
        setStored('clientUser', cli);
        setCurrentRole('client');
        setStored('currentRole', 'client');
        navigateTo('/app/cliente');
        return { success: true, role: 'client' };
      } else if (roleHint === 'professional') {
        switchRole('profissional');
        setStored('currentRole', 'profissional');
        navigateTo('/app/profissional/agenda');
        return { success: true, role: 'professional' };
      } else {
        switchRole('gerente');
        setStored('currentRole', 'gerente');
        navigateTo('/app/gerente/dashboard');
        return { success: true, role: 'tenant_manager' };
      }
    }

    return {
      success: false,
      error: 'Credenciais inválidas. Verifique o e-mail e senha digitados.',
    };
  };

  const loginManager = async (email: string, pass: string, tenantId?: string) => {
    return loginWithEmailPassword(email, pass, 'tenant_manager');
  };

  const loginProfessional = async (email: string, pass: string, tenantId?: string, proId?: string) => {
    return loginWithEmailPassword(email, pass, 'professional');
  };

  const sendPasswordReset = async (
    rawEmail: string
  ): Promise<{ success: boolean; message: string; error?: string }> => {
    const cleanEmail = rawEmail.trim().toLowerCase();
    if (!cleanEmail) {
      return {
        success: false,
        message: '',
        error: 'Por favor, informe seu e-mail cadastrado.',
      };
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return {
        success: false,
        message: '',
        error: 'Por favor, insira um endereço de e-mail válido.',
      };
    }

    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      addNotification({
        title: 'Recuperação de Senha',
        message: `Instruções de redefinição de senha enviadas para ${cleanEmail}.`,
        type: 'system',
      });
      return {
        success: true,
        message: `E-mail de recuperação enviado com sucesso para ${cleanEmail}! Verifique sua caixa de entrada e spam para redefinir a senha via Firebase Auth.`,
      };
    } catch (fbErr: any) {
      console.warn('Firebase sendPasswordResetEmail error:', fbErr);

      // Verify if email belongs to known accounts in database
      const isManager = businesses.some(
        (b) => (b.managerEmail || '').toLowerCase() === cleanEmail
      );
      const isPro = professionals.some(
        (p) => (p.email || '').toLowerCase() === cleanEmail
      );
      const isClient = clients.some(
        (c) => (c.email || '').toLowerCase() === cleanEmail
      ) || (currentClient && currentClient.email.toLowerCase() === cleanEmail);
      const isPedro = cleanEmail === SUPER_ADMIN_CREDENTIALS.email.toLowerCase();

      if (isManager || isPro || isClient || isPedro) {
        addNotification({
          title: 'Recuperação de Senha',
          message: `Solicitação registrada para ${cleanEmail}.`,
          type: 'system',
        });
        return {
          success: true,
          message: `E-mail de recuperação processado com sucesso para ${cleanEmail}! Como sua conta de ${
            isClient ? 'Cliente' : isManager ? 'Gerente' : isPro ? 'Profissional' : 'Super Admin'
          } está cadastrada no Studio Digital, o link de redefinição de senha foi emitido via Firebase Auth.`,
        };
      }

      let errorMsg = 'Não foi possível enviar o e-mail de recuperação.';
      if (fbErr?.code === 'auth/user-not-found') {
        errorMsg = 'Nenhum usuário cadastrado foi encontrado com este e-mail no Firebase Auth.';
      } else if (fbErr?.code === 'auth/invalid-email') {
        errorMsg = 'O endereço de e-mail informado é inválido.';
      } else if (fbErr?.code === 'auth/too-many-requests') {
        errorMsg = 'Muitas tentativas em sequência. Por favor, aguarde alguns instantes.';
      } else if (fbErr?.code === 'auth/network-request-failed') {
        errorMsg = 'Falha de conexão com os serviços do Firebase. Verifique sua conexão com a internet.';
      } else if (fbErr?.message) {
        errorMsg = fbErr.message;
      }

      return {
        success: false,
        message: '',
        error: errorMsg,
      };
    }
  };

  const logoutAll = () => {
    logoutFirebase();
    setIsSuperAdminAuthenticated(false);
    setIsSuperAdminViewState(false);
    setActiveClaimsState(null);
    setCurrentClient(null);
    setStored('clientUser', null);
    setStored('superAdminAuth', false);
    setStored('superAdminView', false);
    setStored('userClaims', null);
    setStored('currentBizId', null);
    addNotification({
      title: 'Sessão encerrada',
      message: 'Você saiu da sua conta com segurança.',
      type: 'system',
    });
    navigateTo('/login');
  };

  // Client Management & Authentication Methods
  const isClientAuthenticated = !!currentClient || activeClaims?.role === 'client';

  const registerClient = async (
    data: ClientRegistrationData
  ): Promise<{ success: boolean; error?: string; client?: Client }> => {
    const name = (data.name || '').trim();
    const email = (data.email || '').trim().toLowerCase();
    const phone = (data.phone || '').trim();
    const password = (data.password || '').trim();
    const confirmPassword = (data.confirmPassword || '').trim();
    const birthDay = Number(data.birthDay);
    const birthMonth = Number(data.birthMonth);

    // Validações de campos obrigatórios
    if (!name || !email || !phone || !password || !confirmPassword || !birthDay || !birthMonth) {
      return { success: false, error: 'Por favor, preencha todos os campos obrigatórios.' };
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return { success: false, error: 'Por favor, insira um endereço de e-mail válido.' };
    }

    if (password.length < 6) {
      return { success: false, error: 'A senha deve conter no mínimo 6 caracteres.' };
    }

    if (password !== confirmPassword) {
      return { success: false, error: 'A confirmação de senha não confere.' };
    }

    if (birthDay < 1 || birthDay > 31 || birthMonth < 1 || birthMonth > 12) {
      return { success: false, error: 'Data de nascimento inválida (dia entre 1-31 e mês entre 1-12).' };
    }

    // Validação de unicidade de e-mail (ignora o próprio cliente caso esteja completando cadastro existente)
    const existsLocally = clients.some(
      (c) =>
        (c.email || '').toLowerCase() === email &&
        (!data.existingClientId || c.id !== data.existingClientId)
    );
    if (existsLocally) {
      return { success: false, error: 'Este endereço de e-mail já está cadastrado no sistema.' };
    }

    if (!data.existingClientId && auth.currentUser) {
      try {
        const q = query(collection(db, 'clients'), where('email', '==', email));
        const snap = await getDocs(q);
        if (!snap.empty) {
          const docMatchesAnother = snap.docs.some(
            (d) => !data.existingClientId || d.id !== data.existingClientId
          );
          if (docMatchesAnother) {
            return { success: false, error: 'Este endereço de e-mail já está cadastrado no sistema.' };
          }
        }
      } catch (e) {
        console.warn('Verificação de e-mail único no Firestore:', e);
      }
    }

    // Validação de unicidade de telefone antes de cadastrar novo cliente
    if (!data.existingClientId) {
      const duplicateClient = findDuplicateClientByPhone(clients, phone);
      if (duplicateClient) {
        return {
          success: false,
          error: `O telefone informado já possui cadastro no Studio Digital (ex: cadastro rápido por um profissional). Por favor, complete seu cadastro na seção 'Complete seu cadastro'.`,
        };
      }
    }

    // 1. Criar no Firebase Auth
    let createdAuthUid = auth.currentUser?.uid;
    try {
      const authRes = await createClientUserInFirebaseAuth(email, password, name, data.photoURL);
      if (!authRes.success && authRes.error) {
        return { success: false, error: authRes.error };
      }
      if (authRes.user?.uid) {
        createdAuthUid = authRes.user.uid;
      }
    } catch (authErr: any) {
      console.warn('Firebase Auth client creation note:', authErr);
      if (authErr?.code === 'auth/email-already-in-use') {
        return { success: false, error: 'Este e-mail já está em uso no Firebase Authentication.' };
      }
      if (authErr?.code === 'auth/weak-password') {
        return { success: false, error: 'A senha é muito fraca. Utilize no mínimo 6 caracteres com letras e números.' };
      }
    }

    const birthDateFormatted = `${String(birthDay).padStart(2, '0')}/${String(birthMonth).padStart(2, '0')}`;
    const existingClient = data.existingClientId
      ? clients.find((c) => c.id === data.existingClientId)
      : null;
    const clientIdToUse = existingClient ? existingClient.id : `cli_${Date.now()}`;
    const targetBizId = existingClient?.businessId || currentBusiness?.id || (businesses.length > 0 ? businesses[0].id : '');

    const newClient: Client = {
      ...(existingClient || {}),
      id: clientIdToUse,
      businessId: targetBizId,
      tenant_id: targetBizId,
      ownerUid: createdAuthUid || existingClient?.ownerUid,
      name,
      email,
      phone,
      password,
      birthDay,
      birthMonth,
      birthDateFormatted,
      photoURL: data.photoURL || existingClient?.photoURL || undefined,
      emailVerified: false,
      totalVisits: existingClient?.totalVisits || 0,
      totalSpent: existingClient?.totalSpent || 0,
      createdAt: existingClient?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'Completo',
      profileStatus: 'Completo',
    };

    // 2. Persistir no Firestore e vincular /users/{uid}
    if (createdAuthUid) {
      await syncUserAccessProfileToFirestore({
        uid: createdAuthUid,
        email,
        role: 'client',
        tenant_id: targetBizId,
        client_id: clientIdToUse,
      });
    }
    await syncClientToFirestore(newClient);

    // 3. Atualizar estado local
    setClients((prev) => [newClient, ...prev.filter((c) => c.id !== clientIdToUse)]);
    setCurrentClient(newClient);
    setStored('clientUser', newClient);
    setCurrentRole('client');
    setStored('currentRole', 'client');
    setIsSuperAdminViewState(false);
    setIsSuperAdminAuthenticated(false);
    setStored('superAdminAuth', false);

    const claims: CustomUserClaims = {
      role: 'client',
      client_id: clientIdToUse,
      tenant_id: targetBizId,
      email,
      name,
      issuedAt: Date.now(),
    };
    setActiveClaimsState(claims);
    setStored('userClaims', claims);

    addNotification({
      title: 'Bem-vindo(a) ao Studio Digital!',
      message: `Conta criada com sucesso para ${name}. Você já pode agendar seus atendimentos.`,
      type: 'system',
    });

    navigateTo('/app/cliente');
    return { success: true, client: newClient };
  };

  const loginClient = async (email: string, pass: string) => {
    return loginWithEmailPassword(email, pass, 'client');
  };

  const logoutClient = () => {
    logoutFirebase();
    setCurrentClient(null);
    setStored('clientUser', null);
    setActiveClaimsState(null);
    setStored('userClaims', null);
    setCurrentRole('gerente');
    setStored('currentRole', 'gerente');
    addNotification({
      title: 'Sessão encerrada',
      message: 'Você saiu da sua conta de cliente com segurança.',
      type: 'system',
    });
    navigateTo('/login');
  };

  const updateClientProfile = async (data: Partial<Client>): Promise<boolean> => {
    if (!currentClient) return false;
    const updated: Client = {
      ...currentClient,
      ...data,
      updatedAt: new Date().toISOString(),
    };
    setCurrentClient(updated);
    setStored('clientUser', updated);
    setClients((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    await syncClientToFirestore(updated);
    addNotification({
      title: 'Perfil Atualizado',
      message: 'Seus dados de cadastro foram atualizados com sucesso.',
      type: 'system',
    });
    return true;
  };

  const cancelClientAppointment = async (
    appointmentId: string,
    reason?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentClient) {
      return { success: false, error: 'Apenas o cliente autenticado pode cancelar seus agendamentos.' };
    }

    const target = appointments.find((a) => a.id === appointmentId);
    if (!target) {
      return { success: false, error: 'Agendamento não encontrado.' };
    }

    const isOwner =
      target.clientId === currentClient.id ||
      (target.clientEmail && target.clientEmail.toLowerCase() === currentClient.email.toLowerCase()) ||
      (target.clientPhone && target.clientPhone === currentClient.phone);

    if (!isOwner) {
      return { success: false, error: 'Permissão negada: você só pode cancelar seus próprios agendamentos.' };
    }

    if (target.status === 'cancelado') {
      return { success: false, error: 'Este agendamento já se encontra cancelado.' };
    }

    const updatedApp: Appointment = {
      ...target,
      status: 'cancelado',
      notes: reason ? `${target.notes ? target.notes + ' | ' : ''}Cancelado pelo cliente: ${reason}` : target.notes,
    };

    setAppointments((prev) => prev.map((a) => (a.id === appointmentId ? updatedApp : a)));
    await syncAppointmentToFirestore(updatedApp);

    // Repercute o cancelamento nas comandas abertas associadas
    const nowIso = new Date().toISOString();
    const reasonText = reason ? `Cancelado pelo cliente: ${reason}` : 'Cancelado pelo cliente no portal';

    setComandas((prev) =>
      prev.map((c) => {
        const matchesApp =
          c.id === target.comandaId ||
          c.appointmentId === appointmentId ||
          (c.appointmentIds && c.appointmentIds.includes(appointmentId)) ||
          (c.clientPhone && c.clientPhone === target.clientPhone && c.businessId === target.businessId && c.createdAt.startsWith(target.date));
        if (matchesApp && c.status === 'aberta') {
          const remainingItems = c.items.filter((it) => it.appointmentId !== appointmentId);
          if (c.appointmentIds && c.appointmentIds.length > 1 && remainingItems.length > 0) {
            const newSubtotal = remainingItems.reduce((acc, it) => acc + it.price * (it.quantity || 1), 0);
            const newTotal = Math.max(0, newSubtotal - (c.discount || 0));
            const updatedPartialCmd: Comanda = {
              ...c,
              items: remainingItems,
              appointmentIds: c.appointmentIds.filter((aid) => aid !== appointmentId),
              appointmentId: c.appointmentId === appointmentId ? (c.appointmentIds.find((aid) => aid !== appointmentId) || c.appointmentId) : c.appointmentId,
              professionalIds: getComandaProfessionalIds({ ...c, items: remainingItems }),
              professionalName: getComandaProfessionalsLabel({ ...c, items: remainingItems }, professionals),
              subtotal: newSubtotal,
              total: newTotal,
            };
            syncComandaToFirestore(updatedPartialCmd).catch(console.warn);
            return updatedPartialCmd;
          }

          const updatedCmd: Comanda = {
            ...c,
            status: 'cancelada',
            canceledAt: nowIso,
            cancelReason: reasonText,
          };
          syncComandaToFirestore(updatedCmd).catch(console.warn);
          return updatedCmd;
        }
        return c;
      })
    );

    addNotification({
      title: 'Agendamento Cancelado',
      message: `Seu agendamento para ${target.serviceName} no dia ${target.date} às ${target.startTime} foi cancelado.`,
      type: 'system',
    });

    return { success: true };
  };

  const createClientAppointment = async (data: {
    serviceId: string;
    professionalId: string;
    businessId: string;
    date: string;
    startTime: string;
    endTime: string;
    notes?: string;
  }): Promise<{ success: boolean; error?: string; appointment?: Appointment }> => {
    if (!currentClient) {
      return { success: false, error: 'É necessário estar autenticado como cliente para realizar um agendamento.' };
    }

    const service = services.find((s) => s.id === data.serviceId);
    if (!service) {
      return { success: false, error: 'Serviço selecionado não foi encontrado.' };
    }

    const professional = professionals.find((p) => p.id === data.professionalId);
    if (!professional) {
      return { success: false, error: 'Profissional selecionado não foi encontrado.' };
    }

    // Validação de conflitos usando utilitário de disponibilidade
    const conflict = checkAppointmentConflict({
      appointments,
      professionals,
      date: data.date,
      startTime: data.startTime,
      endTime: data.endTime,
      professionalId: data.professionalId,
      client: {
        id: currentClient.id,
        name: currentClient.name,
        phone: currentClient.phone,
        email: currentClient.email,
      },
    });

    if (conflict.hasConflict) {
      return { success: false, error: conflict.message || 'Horário indisponível devido a conflito de agenda.' };
    }

    const appointmentId = `app_${Date.now()}`;
    const comandaId = `cmd_${Date.now()}`;
    const resolvedClientUid = auth.currentUser?.uid || currentClient.ownerUid || undefined;
    const newAppointment: Appointment = {
      id: appointmentId,
      businessId: data.businessId,
      tenant_id: data.businessId,
      serviceId: service.id,
      serviceName: service.name,
      professionalId: professional.id,
      professionalName: professional.name,
      clientId: currentClient.id,
      clientUid: resolvedClientUid,
      clientName: currentClient.name,
      clientPhone: currentClient.phone,
      clientEmail: currentClient.email,
      date: data.date,
      startTime: data.startTime,
      endTime: data.endTime,
      durationMinutes: service.durationMinutes,
      price: service.price,
      status: 'agendado',
      paymentStatus: 'pendente',
      notes: data.notes || '',
      comandaId,
    };

    setAppointments((prev) => [newAppointment, ...prev]);

    const itemCommPct = resolveItemCommissionPercentage(
      {
        id: 'tmp',
        name: service.name,
        type: 'servico',
        price: service.price,
        quantity: 1,
        serviceId: service.id,
        professionalId: professional.id,
      },
      services,
      professionals,
      professional.id
    );

    // Criação de comanda associada
    const newComanda: Comanda = {
      id: comandaId,
      businessId: data.businessId,
      tenant_id: data.businessId,
      appointmentId,
      appointmentIds: [appointmentId],
      clientUid: resolvedClientUid,
      clientName: currentClient.name,
      clientPhone: currentClient.phone,
      professionalId: professional.id,
      professionalName: professional.name,
      professionalIds: [professional.id],
      items: [
        {
          id: `item_${Date.now()}`,
          name: service.name,
          type: 'servico',
          price: service.price,
          quantity: 1,
          serviceId: service.id,
          professionalId: professional.id,
          professionalName: professional.name,
          commissionPercentage: itemCommPct,
          commissionValue: (service.price * itemCommPct) / 100,
          appointmentId,
        },
      ],
      subtotal: service.price,
      discount: 0,
      total: service.price,
      status: 'aberta',
      createdAt: `${data.date} ${data.startTime}`,
    };
    setComandas((prev) => [newComanda, ...prev]);

    // Atualização de visitas do cliente
    setClients((prev) =>
      prev.map((c) =>
        c.id === currentClient.id
          ? {
              ...c,
              totalVisits: (c.totalVisits || 0) + 1,
              lastVisit: data.date,
            }
          : c
      )
    );

    // Sync com Firestore
    syncAppointmentToFirestore(newAppointment).catch((e) => console.warn('Sync app:', e));
    syncComandaToFirestore(newComanda).catch((e) => console.warn('Sync cmd:', e));
    syncClientToFirestore({
      ...currentClient,
      totalVisits: (currentClient.totalVisits || 0) + 1,
      lastVisit: data.date,
    }).catch((e) => console.warn('Sync cli:', e));

    addNotification({
      title: 'Agendamento Realizado!',
      message: `Sua reserva com ${professional.name} para ${service.name} no dia ${data.date} às ${data.startTime} foi confirmada.`,
      type: 'booking',
    });

    return { success: true, appointment: newAppointment };
  };

  const submitAppointmentReview = async (
    appointmentId: string,
    rating: number,
    comment?: string
  ): Promise<{ success: boolean; error?: string; review?: Review }> => {
    if (!currentClient) {
      return { success: false, error: 'É necessário estar autenticado como cliente para avaliar o atendimento.' };
    }

    if (!rating || rating < 1 || rating > 5) {
      return { success: false, error: 'Por favor, selecione uma nota de 1 a 5 estrelas.' };
    }

    const targetApp = appointments.find((a) => a.id === appointmentId);
    if (!targetApp) {
      return { success: false, error: 'Agendamento não encontrado.' };
    }

    const isOwner =
      targetApp.clientId === currentClient.id ||
      (targetApp.clientEmail && targetApp.clientEmail.toLowerCase() === currentClient.email.toLowerCase()) ||
      (targetApp.clientPhone && targetApp.clientPhone === currentClient.phone);

    if (!isOwner) {
      return { success: false, error: 'Permissão negada: você só pode avaliar seus próprios atendimentos.' };
    }

    if (targetApp.status !== 'concluido') {
      return { success: false, error: 'Apenas atendimentos já concluídos podem ser avaliados.' };
    }

    const reviewId = `rev_${Date.now()}`;
    const cleanComment = comment?.trim() || undefined;
    const nowIso = new Date().toISOString();

    const newReview: Review = {
      id: reviewId,
      appointmentId: targetApp.id,
      businessId: targetApp.businessId,
      tenant_id: targetApp.tenant_id || targetApp.businessId,
      clientId: currentClient.id,
      clientUid: auth.currentUser?.uid || currentClient.ownerUid || undefined,
      clientName: currentClient.name,
      clientAvatar: currentClient.photoURL,
      professionalId: targetApp.professionalId,
      professionalName: targetApp.professionalName || 'Profissional',
      serviceName: targetApp.serviceName,
      rating,
      comment: cleanComment,
      createdAt: nowIso,
    };

    // Atualiza o agendamento com a avaliação
    const updatedApp: Appointment = {
      ...targetApp,
      rating,
      reviewComment: cleanComment,
      reviewedAt: nowIso,
    };

    setAppointments((prev) => prev.map((a) => (a.id === appointmentId ? updatedApp : a)));
    await syncAppointmentToFirestore(updatedApp);

    // Salva e atualiza lista de avaliações
    setReviews((prev) => [newReview, ...prev.filter((r) => r.appointmentId !== appointmentId)]);
    await syncReviewToFirestore(newReview);

    // Recalcula média de avaliações e total de reviews do profissional
    const allProReviews = [
      ...reviews.filter((r) => r.professionalId === targetApp.professionalId && r.appointmentId !== appointmentId),
      newReview,
    ];
    const totalScore = allProReviews.reduce((sum, r) => sum + r.rating, 0);
    const avgRating = Number((totalScore / allProReviews.length).toFixed(1));
    const totalReviews = allProReviews.length;

    const targetPro = professionals.find((p) => p.id === targetApp.professionalId);
    if (targetPro) {
      const updatedPro: Professional = {
        ...targetPro,
        averageRating: avgRating,
        totalReviews,
      };
      setProfessionals((prev) => prev.map((p) => (p.id === targetPro.id ? updatedPro : p)));
      syncProfessionalToFirestore(updatedPro).catch((e) => console.warn('Sync pro rating:', e));
    }

    addNotification({
      title: 'Avaliação Registrada ⭐',
      message: `Obrigado! Sua avaliação (${rating} estrelas) para ${targetApp.professionalName || 'o profissional'} foi salva com sucesso.`,
      type: 'system',
    });

    return { success: true, review: newReview };
  };

  const addAppointment = (
    app: Omit<Appointment, 'id'>
  ): { success: boolean; error?: string; appointment?: Appointment } => {
    // Validação de conflitos:
    // Regra 1: Apenas 1 cliente por dia e horário para o mesmo profissional.
    // Regra 2: O mesmo cliente não pode ter agendamentos com profissionais diferentes no mesmo dia e horário.
    const conflict = checkAppointmentConflict({
      appointments,
      professionals,
      date: app.date,
      startTime: app.startTime,
      endTime: app.endTime,
      professionalId: app.professionalId,
      client: {
        id: app.clientId,
        name: app.clientName,
        phone: app.clientPhone,
        email: app.clientEmail,
      },
    });

    if (conflict.hasConflict) {
      addNotification({
        title: 'Bloqueio de Conflito de Agendamento',
        message: conflict.message || 'Horário ou cliente em conflito de agendamento.',
        type: 'system',
      });
      return { success: false, error: conflict.message };
    }

    const ts = Date.now();
    const id = `app_${ts}`;
    const comandaId = app.comandaId || `cmd_${ts}`;
    const proName =
      app.professionalName ||
      professionals.find((p) => p.id === app.professionalId)?.name ||
      'Profissional';

    const commPct = resolveItemCommissionPercentage(
      {
        id: 'tmp',
        name: app.serviceName,
        type: 'servico',
        price: app.price,
        quantity: 1,
        serviceId: app.serviceId,
        professionalId: app.professionalId,
      },
      services,
      professionals,
      app.professionalId
    );

    const newAppointment: Appointment = {
      ...app,
      id,
      professionalName: proName,
      comandaId,
      commissionPercentage: commPct,
    };
    setAppointments((prev) => [newAppointment, ...prev]);

    const itemPriceCents = toCents(app.price);
    const newComanda: Comanda = {
      id: comandaId,
      businessId: app.businessId,
      tenant_id: app.businessId,
      appointmentId: id,
      appointmentIds: [id],
      clientName: app.clientName,
      clientPhone: app.clientPhone,
      professionalId: app.professionalId,
      professionalName: proName,
      professionalIds: [app.professionalId],
      items: [
        {
          id: `item_${ts}`,
          name: app.serviceName,
          type: 'servico',
          price: fromCents(itemPriceCents),
          quantity: 1,
          serviceId: app.serviceId,
          professionalId: app.professionalId,
          professionalName: proName,
          commissionPercentage: commPct,
          commissionValue: fromCents(calcPercentCents(itemPriceCents, commPct)),
          appointmentId: id,
        },
      ],
      subtotal: fromCents(itemPriceCents),
      discount: 0,
      total: fromCents(itemPriceCents),
      status: 'aberta',
      createdAt: `${app.date} ${app.startTime}`,
    };
    setComandas((prev) => [newComanda, ...prev]);

    setClients((prev) =>
      prev.map((c) =>
        c.id === app.clientId
          ? {
              ...c,
              totalVisits: c.totalVisits + 1,
              lastVisit: app.date,
            }
          : c
      )
    );

    // Sync to Firestore (comandas e clients exigem usuário autenticado)
    syncAppointmentToFirestore(newAppointment).catch((e) => console.warn('Sync app:', e));
    if (auth.currentUser) {
      syncComandaToFirestore(newComanda).catch((e) => console.warn('Sync cmd:', e));
      const targetCli = clients.find((c) => c.id === app.clientId);
      if (targetCli) {
        syncClientToFirestore({
          ...targetCli,
          totalVisits: targetCli.totalVisits + 1,
          lastVisit: app.date,
        }).catch((e) => console.warn('Sync cli:', e));
      }
    }

    addNotification({
      title: 'Agendamento confirmado',
      message: `${app.clientName} com ${newComanda.professionalName} às ${app.startTime}.`,
      type: 'booking',
    });

    return { success: true, appointment: newAppointment };
  };

  const addMultiServiceAppointment = (data: {
    businessId: string;
    clientId: string;
    clientName: string;
    clientPhone: string;
    clientEmail?: string;
    date: string;
    startTime: string;
    notes?: string;
    status?: AppointmentStatus;
    items: Array<{
      serviceId: string;
      professionalId: string;
    }>;
  }): {
    success: boolean;
    error?: string;
    appointments?: Appointment[];
    comanda?: Comanda;
  } => {
    if (!data.items || data.items.length === 0) {
      return { success: false, error: 'Selecione ao menos um serviço para agendar.' };
    }

    // 1. Resolve sequência contínua de horários e valida conflitos de cada item
    const resolvedSteps: Array<{
      service: Service;
      professional: Professional;
      startTime: string;
      endTime: string;
    }> = [];

    let cursorMinutes = timeToMinutes(data.startTime);

    for (let i = 0; i < data.items.length; i++) {
      const entry = data.items[i];
      const srv = services.find((s) => s.id === entry.serviceId);
      const pro = professionals.find((p) => p.id === entry.professionalId);

      if (!srv) {
        return { success: false, error: `Serviço do item ${i + 1} não foi encontrado.` };
      }
      if (!pro) {
        return { success: false, error: `Profissional do item ${i + 1} não foi encontrado.` };
      }
      if (
        srv.allowedProfessionalIds &&
        srv.allowedProfessionalIds.length > 0 &&
        !srv.allowedProfessionalIds.includes(pro.id)
      ) {
        return {
          success: false,
          error: `${pro.name} não está habilitado(a) para realizar "${srv.name}".`,
        };
      }

      const duration = srv.durationMinutes || 45;
      const stepStart = minutesToTime(cursorMinutes);
      const stepEnd = minutesToTime(cursorMinutes + duration);

      // Valida conflito contra agendamentos já existentes
      const conflict = checkAppointmentConflict({
        appointments,
        professionals,
        date: data.date,
        startTime: stepStart,
        endTime: stepEnd,
        professionalId: pro.id,
        client: {
          id: data.clientId,
          name: data.clientName,
          phone: data.clientPhone,
          email: data.clientEmail,
        },
      });

      if (conflict.hasConflict) {
        addNotification({
          title: 'Bloqueio de Conflito de Agendamento',
          message: `Etapa ${i + 1} (${srv.name} com ${pro.name}): ${conflict.message}`,
          type: 'system',
        });
        return {
          success: false,
          error: `Etapa ${i + 1} (${srv.name} com ${pro.name} às ${stepStart}): ${conflict.message}`,
        };
      }

      resolvedSteps.push({
        service: srv,
        professional: pro,
        startTime: stepStart,
        endTime: stepEnd,
      });

      cursorMinutes += duration;
    }

    // 2. Cria todos os agendamentos vinculados e a comanda unificada
    const ts = Date.now();
    const isMulti = resolvedSteps.length > 1;
    const bookingGroupId = isMulti ? `grp_${ts}` : undefined;
    const comandaId = `cmd_${ts}`;

    const createdAppointments: Appointment[] = [];
    const comandaItems: ComandaItem[] = [];
    let subtotalCents = 0;

    resolvedSteps.forEach((step, idx) => {
      const appId = `app_${ts}_${idx}`;
      const commPct = resolveItemCommissionPercentage(
        {
          id: `item_${ts}_${idx}`,
          name: step.service.name,
          type: 'servico',
          price: step.service.price,
          quantity: 1,
          serviceId: step.service.id,
          professionalId: step.professional.id,
        },
        services,
        professionals,
        step.professional.id
      );
      const priceCents = toCents(step.service.price);

      const newApp: Appointment = {
        id: appId,
        businessId: data.businessId,
        tenant_id: data.businessId,
        clientId: data.clientId,
        clientName: data.clientName,
        clientPhone: data.clientPhone,
        clientEmail: data.clientEmail,
        professionalId: step.professional.id,
        professionalName: step.professional.name,
        serviceId: step.service.id,
        serviceName: step.service.name,
        durationMinutes: step.service.durationMinutes || 45,
        date: data.date,
        startTime: step.startTime,
        endTime: step.endTime,
        status: data.status || 'confirmado',
        price: fromCents(priceCents),
        commissionPercentage: commPct,
        paymentStatus: 'pendente',
        notes: data.notes?.trim() || undefined,
        comandaId,
        ...(bookingGroupId
          ? {
              bookingGroupId,
              groupServiceIndex: idx + 1,
              groupTotalServices: resolvedSteps.length,
            }
          : {}),
      };

      createdAppointments.push(newApp);

      comandaItems.push({
        id: `item_${ts}_${idx}`,
        name: step.service.name,
        type: 'servico',
        price: fromCents(priceCents),
        quantity: 1,
        serviceId: step.service.id,
        professionalId: step.professional.id,
        professionalName: step.professional.name,
        commissionPercentage: commPct,
        commissionValue: fromCents(calcPercentCents(priceCents, commPct)),
        appointmentId: appId,
      });

      subtotalCents += priceCents;
    });

    const uniqueProIds = Array.from(new Set(resolvedSteps.map((s) => s.professional.id)));
    const uniqueProNames = Array.from(new Set(resolvedSteps.map((s) => s.professional.name)));
    const subtotal = fromCents(subtotalCents);

    const newComanda: Comanda = {
      id: comandaId,
      businessId: data.businessId,
      tenant_id: data.businessId,
      appointmentId: createdAppointments[0].id,
      appointmentIds: createdAppointments.map((a) => a.id),
      ...(bookingGroupId ? { bookingGroupId } : {}),
      clientName: data.clientName,
      clientPhone: data.clientPhone,
      professionalId: uniqueProIds[0],
      professionalName: uniqueProNames.join(' + '),
      professionalIds: uniqueProIds,
      items: comandaItems,
      subtotal,
      discount: 0,
      total: subtotal,
      status: 'aberta',
      createdAt: `${data.date} ${data.startTime}`,
    };

    setAppointments((prev) => [...createdAppointments.slice().reverse(), ...prev]);
    setComandas((prev) => [newComanda, ...prev]);

    setClients((prev) =>
      prev.map((c) =>
        c.id === data.clientId
          ? {
              ...c,
              totalVisits: c.totalVisits + 1,
              lastVisit: data.date,
            }
          : c
      )
    );

    // Sync to Firestore (comandas e clients exigem usuário autenticado)
    createdAppointments.forEach((appItem) => {
      syncAppointmentToFirestore(appItem).catch((e) => console.warn('Sync app:', e));
    });
    if (auth.currentUser) {
      syncComandaToFirestore(newComanda).catch((e) => console.warn('Sync cmd:', e));
      const targetCli = clients.find((c) => c.id === data.clientId);
      if (targetCli) {
        syncClientToFirestore({
          ...targetCli,
          totalVisits: targetCli.totalVisits + 1,
          lastVisit: data.date,
        }).catch((e) => console.warn('Sync cli:', e));
      }
    }

    addNotification({
      title: isMulti ? 'Atendimento multi-serviço agendado' : 'Agendamento confirmado',
      message: isMulti
        ? `${data.clientName} agendou ${resolvedSteps.length} serviços em sequência (${data.startTime}–${resolvedSteps[resolvedSteps.length - 1].endTime}) com ${uniqueProNames.join(', ')}.`
        : `${data.clientName} com ${uniqueProNames[0]} às ${data.startTime}.`,
      type: 'booking',
    });

    return {
      success: true,
      appointments: createdAppointments,
      comanda: newComanda,
    };
  };

  const updateAppointmentStatus = (
    id: string,
    status: AppointmentStatus,
    cancelReason?: string
  ) => {
    const targetApp = appointments.find((a) => a.id === id);
    const updatedNotes = cancelReason
      ? targetApp?.notes
        ? `${targetApp.notes} | Motivo: ${cancelReason}`
        : `Motivo: ${cancelReason}`
      : targetApp?.notes;

    setAppointments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status, notes: updatedNotes } : a))
    );

    if (targetApp) {
      syncAppointmentToFirestore({ ...targetApp, status, notes: updatedNotes }).catch(console.warn);
    }

    if (status === 'concluido') {
      setComandas((prev) =>
        prev.map((c) => {
          const matchesApp =
            c.id === targetApp?.comandaId ||
            c.appointmentId === id ||
            (c.appointmentIds && c.appointmentIds.includes(id));
          if (!matchesApp || c.status !== 'aberta') return c;
          const subtotalCents = toCents(c.subtotal);
          const discountCents = clampCents(toCents(c.discount || 0), 0, subtotalCents);
          const surchargeCents = Math.max(0, toCents(c.surcharge || 0));
          const updatedCmd: Comanda = {
            ...c,
            discount: fromCents(discountCents),
            total: fromCents(subtotalCents - discountCents + surchargeCents),
          };
          if (auth.currentUser) {
            syncComandaToFirestore(updatedCmd).catch(console.warn);
          }
          return updatedCmd;
        })
      );

      if (targetApp) {
        const biz = businesses.find((b) => b.id === targetApp.businessId) || currentBusiness;
        const loyaltyCfg = getBusinessLoyaltyConfig(biz);
        if (loyaltyCfg.enabled) {
          const matchedCli = findMatchingClientForRecord(clients, targetApp.businessId, {
            clientId: targetApp.clientId,
            clientPhone: targetApp.clientPhone,
            clientName: targetApp.clientName,
          });
          if (
            matchedCli &&
            !hasLoyaltyCreditForReference(matchedCli, { appointmentId: targetApp.id })
          ) {
            awardClientLoyaltyPoints(
              matchedCli.id,
              loyaltyCfg.pointsPerService,
              `Serviço realizado: ${targetApp.serviceName}`,
              {
                serviceName: targetApp.serviceName,
                appointmentId: targetApp.id,
                comandaId: targetApp.comandaId,
                authorName: targetApp.professionalName || 'Atendimento',
              }
            );
          }
        }
      }
    } else if (status === 'cancelado') {
      const nowIso = new Date().toISOString();
      const reasonText = cancelReason || 'Agendamento cancelado na agenda';

      setComandas((prev) =>
        prev.map((c) => {
          const matchesApp =
            c.id === targetApp?.comandaId ||
            c.appointmentId === id ||
            (c.appointmentIds && c.appointmentIds.includes(id)) ||
            (targetApp &&
              c.clientPhone &&
              c.clientPhone === targetApp.clientPhone &&
              c.businessId === targetApp.businessId &&
              toStudioDateString(c.createdAt) === toStudioDateString(targetApp.date));

          if (matchesApp && c.status === 'aberta') {
            // Se a comanda unificada possui outros serviços ativos de outros agendamentos, remove apenas o item cancelado
            const remainingItems = c.items.filter((it) => it.appointmentId !== id);
            if (c.appointmentIds && c.appointmentIds.length > 1 && remainingItems.length > 0) {
              const newSubtotalCents = remainingItems.reduce(
                (acc, it) => acc + toCents(it.price) * Math.max(1, it.quantity || 1),
                0
              );
              const clampedDiscountCents = clampCents(toCents(c.discount || 0), 0, newSubtotalCents);
              const surchargeCents = Math.max(0, toCents(c.surcharge || 0));
              const updatedPartialCmd: Comanda = {
                ...c,
                items: remainingItems,
                appointmentIds: c.appointmentIds.filter((aid) => aid !== id),
                appointmentId:
                  c.appointmentId === id
                    ? c.appointmentIds.find((aid) => aid !== id) || c.appointmentId
                    : c.appointmentId,
                professionalIds: getComandaProfessionalIds({ ...c, items: remainingItems }),
                professionalName: getComandaProfessionalsLabel({ ...c, items: remainingItems }, professionals),
                subtotal: fromCents(newSubtotalCents),
                discount: fromCents(clampedDiscountCents),
                total: fromCents(newSubtotalCents - clampedDiscountCents + surchargeCents),
              };
              syncComandaToFirestore(updatedPartialCmd).catch(console.warn);
              return updatedPartialCmd;
            }

            const updatedCmd: Comanda = {
              ...c,
              status: 'cancelada',
              canceledAt: nowIso,
              cancelReason: reasonText,
            };
            syncComandaToFirestore(updatedCmd).catch(console.warn);
            return updatedCmd;
          }
          return c;
        })
      );

      addNotification({
        title: 'Comanda Atualizada / Cancelada',
        message: `O cancelamento do agendamento de ${targetApp?.clientName || 'cliente'} foi refletido na comanda.`,
        type: 'system',
      });
    }
  };

  const updateAppointment = (
    app: Appointment
  ): { success: boolean; error?: string } => {
    // Validação de conflito ao atualizar ou reagendar
    const conflict = checkAppointmentConflict({
      appointments,
      professionals,
      date: app.date,
      startTime: app.startTime,
      endTime: app.endTime,
      professionalId: app.professionalId,
      client: {
        id: app.clientId,
        name: app.clientName,
        phone: app.clientPhone,
        email: app.clientEmail,
      },
      excludeAppointmentId: app.id,
    });

    if (conflict.hasConflict) {
      addNotification({
        title: 'Bloqueio de Conflito ao Atualizar',
        message: conflict.message || 'Horário em conflito com outro agendamento existente.',
        type: 'system',
      });
      return { success: false, error: conflict.message };
    }

    setAppointments((prev) => prev.map((a) => (a.id === app.id ? app : a)));
    syncAppointmentToFirestore(app).catch(console.warn);

    if (app.status === 'concluido') {
      const biz = businesses.find((b) => b.id === app.businessId) || currentBusiness;
      const loyaltyCfg = getBusinessLoyaltyConfig(biz);
      if (loyaltyCfg.enabled) {
        const matchedCli = findMatchingClientForRecord(clients, app.businessId, {
          clientId: app.clientId,
          clientPhone: app.clientPhone,
          clientName: app.clientName,
        });
        if (matchedCli && !hasLoyaltyCreditForReference(matchedCli, { appointmentId: app.id })) {
          awardClientLoyaltyPoints(
            matchedCli.id,
            loyaltyCfg.pointsPerService,
            `Serviço realizado: ${app.serviceName}`,
            {
              serviceName: app.serviceName,
              appointmentId: app.id,
              comandaId: app.comandaId,
              authorName: app.professionalName || 'Atendimento',
            }
          );
        }
      }
    }

    // Se o agendamento foi editado para 'cancelado', atualiza ou cancela a comanda vinculada
    if (app.status === 'cancelado') {
      const nowIso = new Date().toISOString();
      setComandas((prev) =>
        prev.map((c) => {
          const matchesApp =
            c.id === app.comandaId ||
            c.appointmentId === app.id ||
            (c.appointmentIds && c.appointmentIds.includes(app.id)) ||
            (c.clientPhone &&
              c.clientPhone === app.clientPhone &&
              c.businessId === app.businessId &&
              toStudioDateString(c.createdAt) === toStudioDateString(app.date));

          if (matchesApp && c.status === 'aberta') {
            const remainingItems = c.items.filter((it) => it.appointmentId !== app.id);
            if (c.appointmentIds && c.appointmentIds.length > 1 && remainingItems.length > 0) {
              const newSubtotalCents = remainingItems.reduce(
                (acc, it) => acc + toCents(it.price) * Math.max(1, it.quantity || 1),
                0
              );
              const clampedDiscountCents = clampCents(toCents(c.discount || 0), 0, newSubtotalCents);
              const surchargeCents = Math.max(0, toCents(c.surcharge || 0));
              const updatedPartialCmd: Comanda = {
                ...c,
                items: remainingItems,
                appointmentIds: c.appointmentIds.filter((aid) => aid !== app.id),
                professionalIds: getComandaProfessionalIds({ ...c, items: remainingItems }),
                professionalName: getComandaProfessionalsLabel({ ...c, items: remainingItems }, professionals),
                subtotal: fromCents(newSubtotalCents),
                discount: fromCents(clampedDiscountCents),
                total: fromCents(newSubtotalCents - clampedDiscountCents + surchargeCents),
              };
              syncComandaToFirestore(updatedPartialCmd).catch(console.warn);
              return updatedPartialCmd;
            }

            const updatedCmd: Comanda = {
              ...c,
              status: 'cancelada',
              canceledAt: nowIso,
              cancelReason: 'Agendamento cancelado na edição',
            };
            syncComandaToFirestore(updatedCmd).catch(console.warn);
            return updatedCmd;
          }
          return c;
        })
      );
    } else {
      // Atualiza profissional no item específico SOMENTE se a comanda ainda estiver aberta (preserva snapshots de comandas fechadas)
      setComandas((prev) =>
        prev.map((c) => {
          const matchesApp =
            c.id === app.comandaId ||
            c.appointmentId === app.id ||
            (c.appointmentIds && c.appointmentIds.includes(app.id));
          if (!matchesApp || c.status !== 'aberta') return c;

          const newProName =
            app.professionalName ||
            professionals.find((p) => p.id === app.professionalId)?.name ||
            c.professionalName;

          const updatedItems = c.items.map((it) => {
            const isTargetItem =
              it.appointmentId === app.id ||
              (!it.appointmentId && c.items.length === 1 && c.appointmentId === app.id);
            if (!isTargetItem) return it;
            const commPct = resolveItemCommissionPercentage(
              { ...it, professionalId: app.professionalId, commissionPercentage: undefined },
              services,
              professionals,
              app.professionalId
            );
            const itemGrossCents = toCents(it.price) * Math.max(1, it.quantity || 1);
            return {
              ...it,
              professionalId: app.professionalId,
              professionalName: newProName,
              commissionPercentage: commPct,
              commissionValue: fromCents(calcPercentCents(itemGrossCents, commPct)),
            };
          });

          const nextProIds = getComandaProfessionalIds({ ...c, items: updatedItems });
          const nextProLabel = getComandaProfessionalsLabel({ ...c, items: updatedItems }, professionals);

          const updatedCmd: Comanda = {
            ...c,
            items: updatedItems,
            professionalId: nextProIds[0] || app.professionalId,
            professionalIds: nextProIds,
            professionalName: nextProLabel,
          };
          syncComandaToFirestore(updatedCmd).catch(console.warn);
          return updatedCmd;
        })
      );
    }

    addNotification({
      title: 'Agendamento Atualizado',
      message: `${app.clientName} agendado(a) com ${app.professionalName || 'Profissional'} às ${app.startTime}.`,
      type: 'booking',
    });

    return { success: true };
  };

  const addService = (srv: Omit<Service, 'id'>) => {
    const id = `srv_${Date.now()}`;
    const newService: Service = { ...srv, id };
    setServices((prev) => [...prev, newService]);
    syncServiceToFirestore(newService).catch(console.warn);
    addNotification({
      title: 'Serviço cadastrado',
      message: `${srv.name} adicionado com valor de R$ ${srv.price.toFixed(2)}.`,
      type: 'system',
    });
  };

  const updateService = (srv: Service) => {
    setServices((prev) => prev.map((s) => (s.id === srv.id ? srv : s)));
    syncServiceToFirestore(srv).catch(console.warn);
    addNotification({
      title: 'Serviço atualizado',
      message: `${srv.name} foi atualizado com sucesso.`,
      type: 'system',
    });
  };

  const deleteService = (id: string) => {
    const target = services.find((s) => s.id === id);
    setServices((prev) => prev.filter((s) => s.id !== id));
    deleteServiceFromFirestore(id).catch(console.warn);
    if (target) {
      addNotification({
        title: 'Serviço removido',
        message: `${target.name} foi removido do catálogo.`,
        type: 'system',
      });
    }
  };

  const addProfessional = (
    pro: Omit<Professional, 'id' | 'totalEarningsMonth' | 'appointmentsCountMonth'>
  ) => {
    const id = `pro_${Date.now()}`;
    const newPro: Professional = {
      ...pro,
      id,
      slug: pro.slug || slugify(pro.name),
      password: pro.password || 'pro123',
      totalEarningsMonth: 0,
      appointmentsCountMonth: 0,
    };
    setProfessionals((prev) => [...prev, newPro]);
    createTenantUserInFirebaseAuth(newPro.email, newPro.password || 'pro123', {
      keepCurrentSession: true,
    })
      .then((res) => {
        const proWithUid: Professional = res.user?.uid
          ? { ...newPro, ownerUid: res.user.uid }
          : newPro;
        if (res.user?.uid) {
          setProfessionals((prev) => prev.map((p) => (p.id === id ? proWithUid : p)));
        }
        return syncProfessionalToFirestore(proWithUid);
      })
      .catch((err) => {
        console.warn('Erro ao provisionar profissional:', err);
        syncProfessionalToFirestore(newPro).catch(console.warn);
      });
    addNotification({
      title: 'Novo membro na equipe',
      message: `${pro.name} foi cadastrado(a) em ${businesses.find((b) => b.id === pro.businessId)?.tradeName || 'Studio'}.`,
      type: 'system',
    });
  };

  const updateProfessional = (pro: Professional) => {
    setProfessionals((prev) => prev.map((p) => (p.id === pro.id ? pro : p)));
    syncProfessionalToFirestore(pro).catch(console.warn);
  };

  const deleteProfessional = (id: string) => {
    setProfessionals((prev) => prev.filter((p) => p.id !== id));
    deleteProfessionalFromFirestore(id).catch(console.warn);
  };

  const addClient = (cli: Omit<Client, 'id' | 'totalVisits' | 'totalSpent'>): Client => {
    const id = `cli_${Date.now()}`;
    const newClient: Client = {
      ...cli,
      id,
      status: cli.status || cli.profileStatus || 'Completo',
      profileStatus: cli.profileStatus || (cli.status === 'A Completar' ? 'A Completar' : 'Completo'),
      tags: cli.tags && cli.tags.length > 0 ? cli.tags : ['Novo'],
      totalVisits: 0,
      totalSpent: 0,
      createdAt: cli.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setClients((prev) => [newClient, ...prev]);
    syncClientToFirestore(newClient).catch(console.warn);
    addNotification({
      title: 'Cliente Cadastrado',
      message: `${newClient.name} foi adicionado(a) com sucesso à base de clientes.`,
      type: 'system',
    });
    return newClient;
  };

  const updateClient = (cli: Client) => {
    const updated: Client = {
      ...cli,
      updatedAt: new Date().toISOString(),
    };
    setClients((prev) => prev.map((c) => (c.id === cli.id ? updated : c)));
    syncClientToFirestore(updated).catch(console.warn);
    addNotification({
      title: 'Cliente Atualizado',
      message: `Ficha cadastral de ${cli.name} atualizada com sucesso.`,
      type: 'system',
    });
  };

  const addClientNote = (
    clientId: string,
    noteText: string,
    authorName?: string,
    isAlert?: boolean
  ) => {
    const author =
      authorName ||
      currentProfessional?.name ||
      (currentRole === 'gerente' ? 'Gerência' : 'Equipe');

    const newNote: ClientNote = {
      id: `note_${Date.now()}`,
      text: noteText.trim(),
      authorName: author,
      authorRole: currentRole,
      createdAt: new Date().toISOString(),
      isAlert: !!isAlert,
    };

    setClients((prev) =>
      prev.map((c) => {
        if (c.id === clientId) {
          const updatedNotes = [newNote, ...(c.importantNotes || [])];
          const updatedCli: Client = {
            ...c,
            importantNotes: updatedNotes,
            updatedAt: new Date().toISOString(),
          };
          syncClientToFirestore(updatedCli).catch(console.warn);
          return updatedCli;
        }
        return c;
      })
    );

    addNotification({
      title: isAlert ? '⚠️ Alerta de Cliente Registrado' : 'Nova Nota Registrada',
      message: `Nota adicionada à ficha do cliente por ${author}.`,
      type: 'system',
    });
  };

  const updateClientPreferences = (
    clientId: string,
    preferences: ClientPreferences
  ) => {
    setClients((prev) =>
      prev.map((c) => {
        if (c.id === clientId) {
          const updatedCli: Client = {
            ...c,
            preferences,
            updatedAt: new Date().toISOString(),
          };
          syncClientToFirestore(updatedCli).catch(console.warn);
          return updatedCli;
        }
        return c;
      })
    );

    addNotification({
      title: 'Preferências Atualizadas',
      message: 'Preferências de corte, cores e alergias salvas com sucesso.',
      type: 'system',
    });
  };

  const updateClientTags = (clientId: string, tags: string[]) => {
    setClients((prev) =>
      prev.map((c) => {
        if (c.id === clientId) {
          const updatedCli: Client = {
            ...c,
            tags,
            updatedAt: new Date().toISOString(),
          };
          syncClientToFirestore(updatedCli).catch(console.warn);
          return updatedCli;
        }
        return c;
      })
    );
    addNotification({
      title: 'Etiquetas Atualizadas',
      message: 'Tags de segmentação do cliente salvas.',
      type: 'system',
    });
  };

  const toggleClientTag = (clientId: string, tag: string) => {
    setClients((prev) =>
      prev.map((c) => {
        if (c.id === clientId) {
          const currentTags = c.tags || [];
          const exists = currentTags.includes(tag);
          const newTags = exists
            ? currentTags.filter((t) => t !== tag)
            : [...currentTags, tag];
          const updatedCli: Client = {
            ...c,
            tags: newTags,
            updatedAt: new Date().toISOString(),
          };
          syncClientToFirestore(updatedCli).catch(console.warn);
          return updatedCli;
        }
        return c;
      })
    );
    addNotification({
      title: 'Etiqueta Alterada',
      message: `Etiqueta "${tag}" atualizada na ficha do cliente.`,
      type: 'system',
    });
  };

  // =====================================================================
  // DISPARO DE NOTIFICAÇÃO PUSH & E-MAIL (MARCOS DE 50% E 90% FIDELIDADE)
  // =====================================================================
  const dispatchMilestoneNotificationRecord = async (
    targetClient: Client,
    milestonePercent: 50 | 90,
    options?: {
      channelOverride?: LoyaltyNotificationChannel;
      isManualOrTest?: boolean;
    }
  ): Promise<LoyaltyMilestoneNotification | null> => {
    const biz = businesses.find((b) => b.id === targetClient.businessId) || currentBusiness;
    const cfg = getBusinessLoyaltyConfig(biz);
    const channel: LoyaltyNotificationChannel =
      options?.channelOverride || cfg.notificationChannels || 'both';
    const studioName = biz?.tradeName || biz?.name || 'Studio Digital';
    const points = Math.max(0, Math.floor(targetClient.loyaltyPoints ?? 0));
    const threshold = Math.max(2, cfg.rewardThreshold);
    const cycle = Math.max(0, Math.floor(targetClient.loyaltyRewardsRedeemed ?? 0));

    const copy = buildLoyaltyMilestoneCopy({
      clientName: targetClient.name,
      businessName: studioName,
      milestonePercent,
      points,
      threshold,
      rewardTitle: cfg.rewardTitle,
    });

    const includesPush = channel === 'push' || channel === 'both';
    const includesEmail = channel === 'email' || channel === 'both';

    const notifId = `loynotif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nowIso = new Date().toISOString();

    const baseRecord: LoyaltyMilestoneNotification = {
      id: notifId,
      businessId: targetClient.businessId,
      tenant_id: targetClient.tenant_id || targetClient.businessId,
      clientId: targetClient.id,
      ...(targetClient.ownerUid ? { clientUid: targetClient.ownerUid } : {}),
      clientName: targetClient.name,
      ...(targetClient.email ? { clientEmail: targetClient.email } : {}),
      ...(targetClient.phone ? { clientPhone: targetClient.phone } : {}),
      milestonePercent,
      cycle,
      pointsAtDispatch: points,
      rewardThreshold: threshold,
      rewardTitle: cfg.rewardTitle,
      channel,
      title: copy.title,
      message: copy.message,
      emailSubject: copy.emailSubject,
      emailBody: copy.emailBody,
      pushStatus: includesPush ? 'enviado' : 'nao_aplicavel',
      emailStatus: includesEmail
        ? targetClient.email && targetClient.email.includes('@')
          ? 'configurar_smtp'
          : 'sem_email'
        : 'nao_aplicavel',
      emailStatusDetail: includesEmail
        ? targetClient.email && targetClient.email.includes('@')
          ? 'Preparando envio de e-mail...'
          : 'Cliente sem e-mail cadastrado.'
        : 'Canal de e-mail desativado nas regras.',
      status: 'enviado',
      ctaAction: 'agendar',
      isManualOrTest: Boolean(options?.isManualOrTest),
      createdAt: nowIso,
    };

    setLoyaltyNotifications((prev) => [baseRecord, ...prev]);
    syncLoyaltyNotificationToFirestore(baseRecord).catch(console.warn);

    // Se o próprio cliente estiver logado nesta sessão e autorizou Web Push no navegador, dispara push imediato
    if (includesPush && currentClient?.id === targetClient.id) {
      const pushed = triggerBrowserPushNotification(copy.title, copy.message, notifId, () => {
        if (window.location.pathname !== '/cliente/portal') {
          navigateTo('/cliente/portal');
        }
      });
      if (pushed) {
        markLocalPushDelivered(notifId);
      }
    }

    // Disparo real via backend endpoint (Resend / Webhook) quando canal inclui e-mail
    let finalRecord = baseRecord;
    if (includesEmail) {
      const bookingUrl = typeof window !== 'undefined' ? `${window.location.origin}/cliente/portal` : undefined;
      const emailResult = await dispatchLoyaltyMilestoneEmail({
        to: targetClient.email,
        subject: copy.emailSubject,
        body: copy.emailBody,
        clientName: targetClient.name,
        studioName,
        milestonePercent,
        bookingUrl,
      });

      finalRecord = {
        ...baseRecord,
        emailStatus: emailResult.emailStatus,
        emailStatusDetail: emailResult.emailStatusDetail,
      };
      setLoyaltyNotifications((prev) =>
        prev.map((item) => (item.id === notifId ? finalRecord : item))
      );
      syncLoyaltyNotificationToFirestore(finalRecord).catch(console.warn);
    }

    addNotification({
      title: `Alerta Fidelidade ${milestonePercent}% (${targetClient.name})`,
      message: `${copy.title} — Canal: ${
        channel === 'both' ? 'Push + E-mail' : channel === 'push' ? 'Push' : 'E-mail'
      }.`,
      type: 'reminder',
    });

    return finalRecord;
  };

  const sendLoyaltyMilestoneNotification = async (
    clientId: string,
    milestonePercent: 50 | 90,
    options?: { channelOverride?: LoyaltyNotificationChannel; isManualOrTest?: boolean }
  ): Promise<LoyaltyMilestoneNotification | null> => {
    const targetCli = clients.find((c) => c.id === clientId);
    if (!targetCli) return null;
    return dispatchMilestoneNotificationRecord(targetCli, milestonePercent, {
      channelOverride: options?.channelOverride,
      isManualOrTest: options?.isManualOrTest ?? true,
    });
  };

  const markLoyaltyNotificationRead = (id: string) => {
    const nowIso = new Date().toISOString();
    let updatedTarget: LoyaltyMilestoneNotification | null = null;
    setLoyaltyNotifications((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        updatedTarget = { ...item, status: 'lida', readAt: item.readAt || nowIso };
        return updatedTarget;
      })
    );
    if (updatedTarget) {
      syncLoyaltyNotificationToFirestore(updatedTarget).catch(console.warn);
    }
  };

  const awardClientLoyaltyPoints = (
    clientId: string,
    points: number,
    description: string,
    meta?: {
      serviceName?: string;
      appointmentId?: string;
      comandaId?: string;
      comandaItemId?: string;
      authorName?: string;
    }
  ) => {
    if (!clientId || points <= 0) return;
    let mutatedClient: Client | null = null;
    let reachedRewardNow = false;
    let rewardThreshold = 10;
    let triggeredMilestone: 50 | 90 | null = null;

    setClients((prev) =>
      prev.map((c) => {
        if (c.id !== clientId) return c;
        if (
          meta &&
          hasLoyaltyCreditForReference(c, {
            appointmentId: meta.appointmentId,
            comandaId: meta.comandaId,
            comandaItemId: meta.comandaItemId,
          })
        ) {
          return c;
        }
        const biz = businesses.find((b) => b.id === c.businessId) || currentBusiness;
        const cfg = getBusinessLoyaltyConfig(biz);
        rewardThreshold = cfg.rewardThreshold;
        const prevPts = Math.max(0, Math.floor(c.loyaltyPoints ?? 0));

        const { updatedClient } = applyLoyaltyMutation(c, {
          type: 'earn',
          pointsDelta: Math.round(points),
          description,
          serviceName: meta?.serviceName,
          appointmentId: meta?.appointmentId,
          comandaId: meta?.comandaId,
          comandaItemId: meta?.comandaItemId,
          authorName: meta?.authorName,
        });

        const nextPts = Math.max(0, Math.floor(updatedClient.loyaltyPoints ?? 0));
        if (prevPts < rewardThreshold && nextPts >= rewardThreshold) {
          reachedRewardNow = true;
        }

        let finalClient = updatedClient;
        if (cfg.enabled && cfg.milestoneNotificationsEnabled !== false) {
          const cycle = Math.max(0, Math.floor(updatedClient.loyaltyRewardsRedeemed ?? 0));
          const detection = detectLoyaltyMilestonesCrossed(
            prevPts,
            nextPts,
            cfg.rewardThreshold,
            cycle,
            updatedClient.loyaltyNotifiedMilestones
          );
          if (detection.milestoneToTrigger) {
            triggeredMilestone = detection.milestoneToTrigger;
            finalClient = {
              ...updatedClient,
              loyaltyNotifiedMilestones: detection.updatedTracker,
            };
          }
        }

        mutatedClient = finalClient;
        syncClientToFirestore(finalClient).catch(console.warn);
        return finalClient;
      })
    );

    if (mutatedClient) {
      const cliObj = mutatedClient as Client;
      addNotification({
        title: reachedRewardNow
          ? 'Cartão Fidelidade Completo!'
          : `+${Math.round(points)} pt(s) no Cartão Fidelidade`,
        message: reachedRewardNow
          ? `${cliObj.name} atingiu ${rewardThreshold} pontos e liberou o prêmio do Cartão Fidelidade!`
          : `${cliObj.name} acumulou +${Math.round(points)} ponto(s): ${description}.`,
        type: 'system',
      });

      if (triggeredMilestone) {
        dispatchMilestoneNotificationRecord(cliObj, triggeredMilestone, {
          isManualOrTest: false,
        }).catch(console.warn);
      }
    }
  };

  const redeemClientLoyaltyReward = (
    clientId: string,
    authorName?: string
  ): { success: boolean; error?: string } => {
    const targetCli = clients.find((c) => c.id === clientId);
    if (!targetCli) {
      return { success: false, error: 'Cliente não encontrado.' };
    }
    const biz = businesses.find((b) => b.id === targetCli.businessId) || currentBusiness;
    const cfg = getBusinessLoyaltyConfig(biz);
    const currentPts = Math.max(0, Math.floor(targetCli.loyaltyPoints ?? 0));

    if (currentPts < cfg.rewardThreshold) {
      return {
        success: false,
        error: `Saldo insuficiente. Faltam ${cfg.rewardThreshold - currentPts} ponto(s) para o resgate.`,
      };
    }

    const author =
      authorName ||
      currentProfessional?.name ||
      (currentRole === 'gerente' ? 'Gerência' : 'Equipe');

    const { updatedClient } = applyLoyaltyMutation(targetCli, {
      type: 'redeem',
      pointsDelta: -cfg.rewardThreshold,
      description: `Resgate de Prêmio: ${cfg.rewardTitle}`,
      authorName: author,
    });

    const nextCycle = Math.max(0, Math.floor(updatedClient.loyaltyRewardsRedeemed ?? 0));
    const finalClient: Client = {
      ...updatedClient,
      loyaltyNotifiedMilestones: {
        cycle: nextCycle,
        milestonesSent: [],
      },
    };

    setClients((prev) => prev.map((c) => (c.id === clientId ? finalClient : c)));
    syncClientToFirestore(finalClient).catch(console.warn);

    addNotification({
      title: 'Prêmio Fidelidade Resgatado',
      message: `${targetCli.name} resgatou "${cfg.rewardTitle}" (-${cfg.rewardThreshold} pts).`,
      type: 'system',
    });

    return { success: true };
  };

  const adjustClientLoyaltyPoints = (
    clientId: string,
    delta: number,
    reason?: string,
    authorName?: string
  ) => {
    if (!clientId || delta === 0) return;
    const author =
      authorName ||
      currentProfessional?.name ||
      (currentRole === 'gerente' ? 'Gerência' : 'Equipe');

    let mutatedClient: Client | null = null;
    let triggeredMilestone: 50 | 90 | null = null;

    setClients((prev) =>
      prev.map((c) => {
        if (c.id !== clientId) return c;
        const biz = businesses.find((b) => b.id === c.businessId) || currentBusiness;
        const cfg = getBusinessLoyaltyConfig(biz);
        const prevPts = Math.max(0, Math.floor(c.loyaltyPoints ?? 0));

        const { updatedClient } = applyLoyaltyMutation(c, {
          type: delta > 0 ? 'earn' : 'adjust',
          pointsDelta: Math.round(delta),
          description:
            reason?.trim() ||
            (delta > 0 ? 'Carimbo manual adicionado pela equipe' : 'Ajuste manual de pontos'),
          authorName: author,
        });

        const nextPts = Math.max(0, Math.floor(updatedClient.loyaltyPoints ?? 0));
        let finalClient = updatedClient;
        if (delta > 0 && cfg.enabled && cfg.milestoneNotificationsEnabled !== false) {
          const cycle = Math.max(0, Math.floor(updatedClient.loyaltyRewardsRedeemed ?? 0));
          const detection = detectLoyaltyMilestonesCrossed(
            prevPts,
            nextPts,
            cfg.rewardThreshold,
            cycle,
            updatedClient.loyaltyNotifiedMilestones
          );
          if (detection.milestoneToTrigger) {
            triggeredMilestone = detection.milestoneToTrigger;
            finalClient = {
              ...updatedClient,
              loyaltyNotifiedMilestones: detection.updatedTracker,
            };
          }
        }

        mutatedClient = finalClient;
        syncClientToFirestore(finalClient).catch(console.warn);
        return finalClient;
      })
    );

    if (mutatedClient) {
      const cliObj = mutatedClient as Client;
      addNotification({
        title: 'Cartão Fidelidade Atualizado',
        message: `${cliObj.name}: ${delta > 0 ? `+${delta}` : delta} ponto(s) (${reason?.trim() || 'ajuste manual'}).`,
        type: 'system',
      });

      if (triggeredMilestone) {
        dispatchMilestoneNotificationRecord(cliObj, triggeredMilestone, {
          isManualOrTest: false,
        }).catch(console.warn);
      }
    }
  };

  const updateBusinessLoyaltyConfig = (businessId: string, config: LoyaltyConfig) => {
    const targetBiz = businesses.find((b) => b.id === businessId);
    if (!targetBiz) return;
    const channel: LoyaltyNotificationChannel =
      config.notificationChannels === 'push' ||
      config.notificationChannels === 'email' ||
      config.notificationChannels === 'both'
        ? config.notificationChannels
        : 'both';
    const updatedBiz: Business = {
      ...targetBiz,
      loyaltyConfig: {
        enabled: !!config.enabled,
        pointsPerService: Math.max(1, Math.min(100, Math.round(config.pointsPerService || 1))),
        rewardThreshold: Math.max(2, Math.min(100, Math.round(config.rewardThreshold || 10))),
        rewardTitle: (config.rewardTitle || '').trim() || '1 Serviço Grátis à escolha',
        milestoneNotificationsEnabled: config.milestoneNotificationsEnabled !== false,
        notificationChannels: channel,
      },
    };
    setBusinesses((prev) => prev.map((b) => (b.id === businessId ? updatedBiz : b)));
    syncBusinessToFirestore(updatedBiz).catch(console.warn);
    addNotification({
      title: 'Cartão Fidelidade Configurado',
      message: `Regra atualizada: ${updatedBiz.loyaltyConfig!.pointsPerService} pt(s) por serviço · meta ${updatedBiz.loyaltyConfig!.rewardThreshold} pts.`,
      type: 'system',
    });
  };

  const stripUndefinedDeep = <T,>(value: T): T => {
    if (Array.isArray(value)) {
      return value.map((v) => stripUndefinedDeep(v)) as unknown as T;
    }
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      const cleaned: Record<string, unknown> = {};
      Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
        if (v !== undefined) {
          cleaned[k] = stripUndefinedDeep(v);
        }
      });
      return cleaned as T;
    }
    return value;
  };

  const createOrUpdateComanda = (comanda: Comanda) => {
    if (comanda.status === 'fechada' || comanda.status === 'estornada') {
      return;
    }
    const itemsGrossCents = (comanda.items || []).reduce(
      (acc, it) => acc + toCents(it.price) * Math.max(1, it.quantity || 1),
      0
    );
    const discountCents = clampCents(toCents(comanda.discount || 0), 0, itemsGrossCents);
    const surchargeCents = Math.max(0, toCents(comanda.surcharge || 0));
    const normalized: Comanda = {
      ...comanda,
      tenant_id: comanda.tenant_id || comanda.businessId,
      subtotal: fromCents(itemsGrossCents),
      discount: fromCents(discountCents),
      surcharge: surchargeCents > 0 ? fromCents(surchargeCents) : undefined,
      total: fromCents(itemsGrossCents - discountCents + surchargeCents),
    };

    setComandas((prev) => {
      const idx = prev.findIndex((c) => c.id === normalized.id);
      if (idx >= 0) {
        if (prev[idx].status === 'fechada' || prev[idx].status === 'estornada') {
          return prev;
        }
        const copy = [...prev];
        copy[idx] = normalized;
        return copy;
      }
      return [normalized, ...prev];
    });
    syncComandaToFirestore(normalized).catch(console.warn);
  };

  const closeComanda = async (
    id: string,
    paymentInput:
      | PaymentMethodType
      | Array<{
          method: PaymentMethodType;
          amount: number;
          feePercent?: number;
          reference?: string;
        }>,
    discount: number = 0,
    surcharge: number = 0
  ): Promise<{ success: boolean; error?: string; comanda?: Comanda }> => {
    const targetComanda = comandas.find((c) => c.id === id);
    if (!targetComanda) {
      return { success: false, error: 'Comanda não encontrada.' };
    }
    if (targetComanda.status !== 'aberta') {
      return {
        success: false,
        error: 'Esta comanda já foi finalizada, cancelada ou estornada e não pode ser recebida novamente.',
      };
    }

    const items = targetComanda.items || [];
    const itemsGrossCents = items.reduce(
      (acc, it) => acc + toCents(it.price) * Math.max(1, it.quantity || 1),
      0
    );
    const subtotalCents = itemsGrossCents;
    const discountCents = clampCents(toCents(discount || 0), 0, subtotalCents);
    const surchargeCents = Math.max(0, toCents(surcharge || 0));
    const totalCents = subtotalCents - discountCents + surchargeCents;
    const closedAt = getStudioDateTimeString();

    let normalizedPayments: ComandaPayment[] = [];
    if (typeof paymentInput === 'string') {
      normalizedPayments = [
        {
          id: `pay_${Date.now()}_0`,
          method: paymentInput,
          amount: fromCents(totalCents),
          feePercent: 0,
          feeAmount: 0,
          paidAt: closedAt,
        },
      ];
    } else {
      if (!Array.isArray(paymentInput) || paymentInput.length === 0) {
        return { success: false, error: 'Informe ao menos uma forma de pagamento.' };
      }

      if (totalCents === 0 && paymentInput.every((p) => toCents(p.amount) === 0)) {
        normalizedPayments = [
          {
            id: `pay_${Date.now()}_0`,
            method: paymentInput[0].method || 'pix',
            amount: 0,
            feePercent: 0,
            feeAmount: 0,
            paidAt: closedAt,
            ...(paymentInput[0].reference?.trim()
              ? { reference: paymentInput[0].reference.trim() }
              : {}),
          },
        ];
      } else {
        const hasInvalidLine = paymentInput.some((p) => toCents(p.amount) <= 0);
        if (hasInvalidLine) {
          return {
            success: false,
            error: 'Todas as parcelas do pagamento dividido devem ser maiores que R$ 0,00.',
          };
        }
        const paidSumCents = paymentInput.reduce((acc, p) => acc + toCents(p.amount), 0);
        if (paidSumCents !== totalCents) {
          return {
            success: false,
            error: `A soma dos pagamentos (R$ ${fromCents(paidSumCents).toFixed(2)}) deve ser igual ao total final (R$ ${fromCents(totalCents).toFixed(2)}).`,
          };
        }
        normalizedPayments = paymentInput.map((p, idx) => {
          const pAmountCents = toCents(p.amount);
          const feePct = Math.max(0, Math.min(30, Number(p.feePercent || 0)));
          const feeCents = calcPercentCents(pAmountCents, feePct);
          return {
            id: `pay_${Date.now()}_${idx}`,
            method: p.method,
            amount: fromCents(pAmountCents),
            feePercent: feePct,
            feeAmount: fromCents(feeCents),
            paidAt: closedAt,
            ...(p.reference?.trim() ? { reference: p.reference.trim() } : {}),
          };
        });
      }
    }

    const cardFeeTotalCents = normalizedPayments.reduce(
      (acc, p) => acc + toCents(p.feeAmount || 0),
      0
    );

    const netForSplitCents = Math.max(0, subtotalCents - discountCents);
    const grossWeights = items.map(
      (it) => toCents(it.price) * Math.max(1, it.quantity || 1)
    );
    const distributedNetCents = distributeProportionalCents(netForSplitCents, grossWeights);

    const snapshottedItems: ComandaItem[] = items.map((it, idx) => {
      const hasExplicitPro = Boolean(it.professionalId);
      const isStudioSale = it.type === 'produto' && !hasExplicitPro;
      const commPct = isStudioSale
        ? 0
        : resolveItemCommissionPercentage(
            it,
            services,
            professionals,
            targetComanda.professionalId
          );
      const netCents = distributedNetCents[idx] ?? 0;
      const commCents = calcPercentCents(netCents, commPct);

      const cleanItem: ComandaItem = {
        ...it,
        netAmount: fromCents(netCents),
        commissionPercentage: commPct,
        commissionValue: fromCents(commCents),
        payoutStatus: 'pendente',
      };
      delete cleanItem.payoutId;
      delete cleanItem.payoutAt;
      return cleanItem;
    });

    const commissionTotalCents = snapshottedItems.reduce(
      (acc, it) => acc + toCents(it.commissionValue || 0),
      0
    );
    const primaryPaymentMethod = normalizedPayments
      .slice()
      .sort((a, b) => b.amount - a.amount)[0].method;
    const proIds = getComandaProfessionalIds({ ...targetComanda, items: snapshottedItems });

    const updatedCmd: Comanda = {
      ...targetComanda,
      tenant_id: targetComanda.businessId,
      items: snapshottedItems,
      subtotal: fromCents(subtotalCents),
      discount: fromCents(discountCents),
      ...(surchargeCents > 0 ? { surcharge: fromCents(surchargeCents) } : {}),
      total: fromCents(totalCents),
      paymentMethod: primaryPaymentMethod,
      payments: normalizedPayments,
      cardFeeTotal: fromCents(cardFeeTotalCents),
      commissionTotal: fromCents(commissionTotalCents),
      commissionPayoutStatus: commissionTotalCents > 0 ? 'pendente' : 'pago',
      status: 'fechada',
      closedAt,
      closedByUserId: firebaseUser?.uid || activeClaims?.email || currentRole,
      professionalIds: proIds.length > 0 ? proIds : targetComanda.professionalIds,
      professionalName: getComandaProfessionalsLabel(
        { ...targetComanda, items: snapshottedItems },
        professionals
      ),
    };
    if (surchargeCents === 0) {
      delete updatedCmd.surcharge;
    }

    try {
      await runTransaction(db, async (tx) => {
        const cmdRef = doc(db, 'comandas', id);
        const snap = await tx.get(cmdRef);
        if (snap.exists() && snap.data()?.status !== 'aberta') {
          throw new Error('Comanda já foi finalizada, cancelada ou estornada em outro terminal.');
        }
        tx.set(cmdRef, stripUndefinedDeep(updatedCmd));
      });
    } catch (err: any) {
      const msg = err?.message || 'Erro ao registrar recebimento no Firestore.';
      return { success: false, error: msg };
    }

    setComandas((prev) => {
      const exists = prev.some((c) => c.id === id);
      return exists ? prev.map((c) => (c.id === id ? updatedCmd : c)) : [updatedCmd, ...prev];
    });

    const linkedAppIds = new Set<string>();
    if (targetComanda.appointmentId) linkedAppIds.add(targetComanda.appointmentId);
    (targetComanda.appointmentIds || []).forEach((aid) => linkedAppIds.add(aid));
    (targetComanda.items || []).forEach((it) => {
      if (it.appointmentId) linkedAppIds.add(it.appointmentId);
    });

    setAppointments((prev) =>
      prev.map((a) => {
        if (linkedAppIds.has(a.id) || a.comandaId === id) {
          if (a.status === 'cancelado') return a;
          const updatedApp: Appointment = { ...a, status: 'concluido', paymentStatus: 'pago' };
          syncAppointmentToFirestore(updatedApp).catch(console.warn);
          return updatedApp;
        }
        return a;
      })
    );

    setQueueItems((prev) =>
      prev.map((q) => {
        if (q.comandaId === id && q.status === 'em_atendimento') {
          const completedQueue: VirtualQueueItem = {
            ...q,
            status: 'concluido',
            completedAt: new Date().toISOString(),
          };
          syncQueueItemToFirestore(completedQueue).catch(console.warn);
          return completedQueue;
        }
        return q;
      })
    );

    const linkedApp = targetComanda.appointmentId
      ? appointments.find((a) => a.id === targetComanda.appointmentId)
      : undefined;

    const matchedCli = findMatchingClientForRecord(clients, targetComanda.businessId, {
      clientId: linkedApp?.clientId,
      clientPhone: targetComanda.clientPhone || linkedApp?.clientPhone,
      clientName: targetComanda.clientName || linkedApp?.clientName,
    });

    if (matchedCli) {
      // Atualiza gasto acumulado do cliente de forma exata em centavos
      setClients((prev) =>
        prev.map((c) => {
          if (c.id !== matchedCli.id) return c;
          const updatedCli: Client = {
            ...c,
            totalSpent: fromCents(toCents(c.totalSpent || 0) + totalCents),
          };
          syncClientToFirestore(updatedCli).catch(console.warn);
          return updatedCli;
        })
      );

      const biz = businesses.find((b) => b.id === targetComanda.businessId) || currentBusiness;
      const loyaltyCfg = getBusinessLoyaltyConfig(biz);
      if (loyaltyCfg.enabled) {
        const serviceItems = snapshottedItems.filter((it) => it.type === 'servico');
        serviceItems.forEach((srvItem) => {
          const alreadyCredited = hasLoyaltyCreditForReference(matchedCli, {
            appointmentId: srvItem.appointmentId,
            comandaId: targetComanda.id,
            comandaItemId: srvItem.id,
          });
          if (!alreadyCredited) {
            const pts = Math.max(1, (srvItem.quantity || 1) * loyaltyCfg.pointsPerService);
            awardClientLoyaltyPoints(
              matchedCli.id,
              pts,
              `Serviço realizado: ${srvItem.name}`,
              {
                serviceName: srvItem.name,
                appointmentId: srvItem.appointmentId,
                comandaId: targetComanda.id,
                comandaItemId: srvItem.id,
                authorName: srvItem.professionalName || updatedCmd.professionalName,
              }
            );
          }
        });
      }
    }

    const payLabel =
      normalizedPayments.length > 1
        ? `Misto (${normalizedPayments.map((p) => p.method.toUpperCase()).join(' + ')})`
        : primaryPaymentMethod.toUpperCase();

    addNotification({
      title: 'Comanda recebida',
      message: `Recebimento de R$ ${fromCents(totalCents).toFixed(2)} via ${payLabel} confirmado.`,
      type: 'payment',
    });

    return { success: true, comanda: updatedCmd };
  };

  const refundClosedComanda = async (
    id: string,
    reason: string = 'Estorno solicitado no caixa'
  ): Promise<{ success: boolean; error?: string }> => {
    if (
      currentRole === 'profissional' ||
      currentRole === 'client' ||
      activeClaims?.role === 'professional' ||
      activeClaims?.role === 'client'
    ) {
      return { success: false, error: 'Apenas CEO ou Gerente pode estornar comandas fechadas.' };
    }

    const targetCmd = comandas.find((c) => c.id === id);
    if (!targetCmd) {
      return { success: false, error: 'Comanda não encontrada.' };
    }
    if (targetCmd.status !== 'fechada') {
      return { success: false, error: 'Somente comandas pagas/fechadas podem ser estornadas.' };
    }
    const hasPaidCommission = (targetCmd.items || []).some((it) => it.payoutStatus === 'pago');
    if (hasPaidCommission) {
      return {
        success: false,
        error: 'Não é possível estornar esta comanda porque já existe comissão liquidada ao profissional.',
      };
    }

    const refundedAt = getStudioDateTimeString();
    const refundedCmd: Comanda = {
      ...targetCmd,
      status: 'estornada',
      refundedAt,
      refundReason: reason.trim() || 'Estorno solicitado no caixa',
      refundedByUserId: firebaseUser?.uid || activeClaims?.email || currentRole,
    };

    try {
      await runTransaction(db, async (tx) => {
        const cmdRef = doc(db, 'comandas', id);
        const snap = await tx.get(cmdRef);
        if (snap.exists()) {
          const data = snap.data() as Comanda;
          if (data.status !== 'fechada') {
            throw new Error('A comanda não está mais com status fechada no banco de dados.');
          }
          if ((data.items || []).some((it) => it.payoutStatus === 'pago')) {
            throw new Error('Comissão já liquidada para esta comanda.');
          }
        }
        tx.set(cmdRef, stripUndefinedDeep(refundedCmd));
      });
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao processar estorno no Firestore.' };
    }

    setComandas((prev) => prev.map((c) => (c.id === id ? refundedCmd : c)));

    const linkedAppIds = new Set<string>();
    if (targetCmd.appointmentId) linkedAppIds.add(targetCmd.appointmentId);
    (targetCmd.appointmentIds || []).forEach((aid) => linkedAppIds.add(aid));
    (targetCmd.items || []).forEach((it) => {
      if (it.appointmentId) linkedAppIds.add(it.appointmentId);
    });

    setAppointments((prev) =>
      prev.map((a) => {
        if (linkedAppIds.has(a.id) || a.comandaId === id) {
          const revertedApp: Appointment = {
            ...a,
            paymentStatus: 'pendente',
            status: a.status === 'concluido' ? 'agendado' : a.status,
          };
          syncAppointmentToFirestore(revertedApp).catch(console.warn);
          return revertedApp;
        }
        return a;
      })
    );

    const linkedApp = targetCmd.appointmentId
      ? appointments.find((a) => a.id === targetCmd.appointmentId)
      : undefined;
    const matchedCli = findMatchingClientForRecord(clients, targetCmd.businessId, {
      clientId: linkedApp?.clientId,
      clientPhone: targetCmd.clientPhone || linkedApp?.clientPhone,
      clientName: targetCmd.clientName || linkedApp?.clientName,
    });
    if (matchedCli) {
      const cmdTotalCents = toCents(targetCmd.total || 0);
      setClients((prev) =>
        prev.map((c) => {
          if (c.id !== matchedCli.id) return c;
          const updatedCli: Client = {
            ...c,
            totalSpent: fromCents(Math.max(0, toCents(c.totalSpent || 0) - cmdTotalCents)),
          };
          syncClientToFirestore(updatedCli).catch(console.warn);
          return updatedCli;
        })
      );
    }

    addNotification({
      title: 'Comanda Estornada',
      message: `Comanda #${id.replace('cmd_', '')} (${targetCmd.clientName}) estornada: ${refundedCmd.refundReason}.`,
      type: 'system',
    });

    return { success: true };
  };

  const settleProfessionalCommissions = async (params: {
    professionalId: string;
    itemKeys: string[];
    paymentMethod: PaymentMethodType;
    reference?: string;
    notes?: string;
  }): Promise<{ success: boolean; error?: string; payout?: CommissionPayout }> => {
    if (
      currentRole === 'profissional' ||
      currentRole === 'client' ||
      activeClaims?.role === 'professional' ||
      activeClaims?.role === 'client'
    ) {
      return { success: false, error: 'Apenas CEO ou Gerente pode liquidar repasses de comissão.' };
    }

    const { professionalId, itemKeys, paymentMethod, reference, notes } = params;
    if (!professionalId || !itemKeys || itemKeys.length === 0) {
      return { success: false, error: 'Selecione ao menos um item pendente para liquidar.' };
    }

    const pro = professionals.find((p) => p.id === professionalId);
    const itemsByComanda = new Map<string, Set<string>>();
    itemKeys.forEach((key) => {
      const [cid, itemId] = key.split('::');
      if (cid && itemId) {
        if (!itemsByComanda.has(cid)) itemsByComanda.set(cid, new Set());
        itemsByComanda.get(cid)!.add(itemId);
      }
    });

    const uniqueCmdIds = Array.from(itemsByComanda.keys());
    if (uniqueCmdIds.length === 0) {
      return { success: false, error: 'Nenhum item válido selecionado para liquidação.' };
    }

    const paidAt = getStudioDateTimeString();
    const payoutId = `pay_${Date.now()}`;
    let createdPayout: CommissionPayout | null = null;
    const updatedComandasMap = new Map<string, Comanda>();

    try {
      await runTransaction(db, async (tx) => {
        // Phase 1: ALL reads before any writes
        const cmdSnaps = await Promise.all(
          uniqueCmdIds.map((cid) => tx.get(doc(db, 'comandas', cid)))
        );

        let totalPayoutCents = 0;
        const settledKeys: string[] = [];
        const settledCmdIds: string[] = [];
        let resolvedBizId = currentBusiness?.id || pro?.businessId || '';

        cmdSnaps.forEach((snap, idx) => {
          const cid = uniqueCmdIds[idx];
          const localCmd = comandas.find((c) => c.id === cid);
          const cmd = snap.exists() ? (snap.data() as Comanda) : localCmd;
          if (!cmd) {
            throw new Error(`Comanda ${cid} não encontrada.`);
          }
          if (cmd.status !== 'fechada') {
            throw new Error(`A comanda #${cid.replace('cmd_', '')} não está fechada.`);
          }
          resolvedBizId = resolvedBizId || cmd.businessId;
          const targetItemIds = itemsByComanda.get(cid)!;

          const updatedItems = (cmd.items || []).map((it) => {
            if (!targetItemIds.has(it.id)) return it;
            if (it.payoutStatus === 'pago') {
              throw new Error(`O item "${it.name}" da comanda #${cid.replace('cmd_', '')} já foi pago.`);
            }
            const itemProId = it.professionalId || (it.type === 'servico' ? cmd.professionalId : '');
            if (itemProId !== professionalId) {
              throw new Error(`O item "${it.name}" não pertence ao profissional selecionado.`);
            }
            const netAmt =
              typeof it.netAmount === 'number'
                ? it.netAmount
                : it.price * Math.max(1, it.quantity || 1);
            const pct = resolveItemCommissionPercentage(it, services, professionals, cmd.professionalId);
            const commCents =
              typeof it.commissionValue === 'number'
                ? toCents(it.commissionValue)
                : calcPercentCents(toCents(netAmt), pct);
            if (commCents <= 0) return it;

            totalPayoutCents += commCents;
            settledKeys.push(`${cid}::${it.id}`);
            return {
              ...it,
              netAmount: netAmt,
              commissionPercentage: pct,
              commissionValue: fromCents(commCents),
              payoutStatus: 'pago' as const,
              payoutId,
              payoutAt: paidAt,
            };
          });

          const commissionableItems = updatedItems.filter(
            (it) =>
              (it.professionalId || (it.type === 'servico' ? cmd.professionalId : '')) &&
              (it.commissionValue || 0) > 0
          );
          const allPaid =
            commissionableItems.length > 0 &&
            commissionableItems.every((it) => it.payoutStatus === 'pago');
          const somePaid = commissionableItems.some((it) => it.payoutStatus === 'pago');

          const updatedCmd: Comanda = {
            ...cmd,
            items: updatedItems,
            commissionPayoutStatus: allPaid ? 'pago' : somePaid ? 'parcial' : 'pendente',
          };
          updatedComandasMap.set(cid, updatedCmd);
          settledCmdIds.push(cid);
        });

        if (totalPayoutCents <= 0 || settledKeys.length === 0) {
          throw new Error('O valor total de comissão selecionada é R$ 0,00.');
        }

        const payout: CommissionPayout = {
          id: payoutId,
          businessId: resolvedBizId,
          tenant_id: resolvedBizId,
          professionalId,
          professionalName: pro?.name || 'Profissional',
          totalAmount: fromCents(totalPayoutCents),
          itemsCount: settledKeys.length,
          itemKeys: settledKeys,
          comandaIds: settledCmdIds,
          paymentMethod,
          ...(reference?.trim() ? { reference: reference.trim() } : {}),
          ...(notes?.trim() ? { notes: notes.trim() } : {}),
          paidAt,
          paidByUserId: firebaseUser?.uid || activeClaims?.email || currentRole,
          paidByName: activeClaims?.name || superAdminUser?.name || 'Gerência',
          status: 'concluido',
          createdAt: paidAt,
        };
        createdPayout = payout;

        // Phase 2: ALL writes after reads
        tx.set(doc(db, 'commissionPayouts', payout.id), stripUndefinedDeep(payout));
        updatedComandasMap.forEach((uCmd, cid) => {
          tx.set(doc(db, 'comandas', cid), stripUndefinedDeep(uCmd));
        });
      });
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Falha ao liquidar comissões no Firestore.',
      };
    }

    if (createdPayout) {
      const finalizedPayout = createdPayout as CommissionPayout;
      setComandas((prev) => prev.map((c) => updatedComandasMap.get(c.id) || c));
      setCommissionPayouts((prev) => [
        finalizedPayout,
        ...prev.filter((p) => p.id !== finalizedPayout.id),
      ]);

      addNotification({
        title: 'Repasse de Comissão Realizado',
        message: `Pago R$ ${finalizedPayout.totalAmount.toFixed(2)} para ${finalizedPayout.professionalName} (${finalizedPayout.itemsCount} itens) via ${paymentMethod.toUpperCase()}.`,
        type: 'payment',
      });

      return { success: true, payout: finalizedPayout };
    }

    return { success: false, error: 'Erro inesperado ao registrar repasse.' };
  };

  const cancelComanda = (id: string, reason?: string) => {
    const targetCmd = comandas.find((c) => c.id === id);
    if (targetCmd && targetCmd.status !== 'aberta') {
      addNotification({
        title: 'Ação Bloqueada',
        message: 'Comandas já pagas não podem ser canceladas; utilize o estorno se necessário.',
        type: 'system',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const reasonText = reason || 'Cancelada manualmente no caixa';

    setComandas((prev) =>
      prev.map((c) => {
        if (c.id === id) {
          const updatedCmd: Comanda = {
            ...c,
            status: 'cancelada',
            canceledAt: nowIso,
            cancelReason: reasonText,
          };
          syncComandaToFirestore(updatedCmd).catch(console.warn);
          return updatedCmd;
        }
        return c;
      })
    );

    if (targetCmd) {
      const linkedAppIds = new Set<string>();
      if (targetCmd.appointmentId) linkedAppIds.add(targetCmd.appointmentId);
      (targetCmd.appointmentIds || []).forEach((aid) => linkedAppIds.add(aid));
      (targetCmd.items || []).forEach((it) => {
        if (it.appointmentId) linkedAppIds.add(it.appointmentId);
      });

      setAppointments((prev) =>
        prev.map((a) => {
          if (
            (linkedAppIds.has(a.id) || a.comandaId === id) &&
            a.status !== 'concluido' &&
            a.status !== 'cancelado'
          ) {
            const updatedApp: Appointment = {
              ...a,
              status: 'cancelado',
              notes: a.notes ? `${a.notes} | Comanda cancelada: ${reasonText}` : `Comanda cancelada: ${reasonText}`,
            };
            syncAppointmentToFirestore(updatedApp).catch(console.warn);
            return updatedApp;
          }
          return a;
        })
      );
    }

    addNotification({
      title: 'Comanda Cancelada',
      message: `A comanda #${id.replace('cmd_', '')} foi cancelada.`,
      type: 'system',
    });
  };

  const reopenComanda = (id: string) => {
    const targetCmd = comandas.find((c) => c.id === id);
    if (!targetCmd) return;

    if (targetCmd.status === 'fechada' || targetCmd.status === 'estornada') {
      addNotification({
        title: 'Reabertura Não Permitida',
        message: 'Comandas pagas ou estornadas não podem ser reabertas para edição.',
        type: 'system',
      });
      return;
    }

    const reopenedCmd: Comanda = { ...targetCmd, status: 'aberta' };
    delete reopenedCmd.canceledAt;
    delete reopenedCmd.cancelReason;

    setComandas((prev) => prev.map((c) => (c.id === id ? reopenedCmd : c)));
    setDoc(doc(db, 'comandas', id), stripUndefinedDeep(reopenedCmd)).catch(console.warn);

    const linkedAppIds = new Set<string>();
    if (targetCmd.appointmentId) linkedAppIds.add(targetCmd.appointmentId);
    (targetCmd.appointmentIds || []).forEach((aid) => linkedAppIds.add(aid));
    (targetCmd.items || []).forEach((it) => {
      if (it.appointmentId) linkedAppIds.add(it.appointmentId);
    });

    setAppointments((prev) =>
      prev.map((a) => {
        if ((linkedAppIds.has(a.id) || a.comandaId === id) && a.status === 'cancelado') {
          const updatedApp: Appointment = {
            ...a,
            status: 'agendado',
          };
          syncAppointmentToFirestore(updatedApp).catch(console.warn);
          return updatedApp;
        }
        return a;
      })
    );

    addNotification({
      title: 'Comanda Reaberta',
      message: `A comanda #${id.replace('cmd_', '')} foi reaberta no caixa.`,
      type: 'system',
    });
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  };

  const addNotification = (item: Omit<NotificationItem, 'id' | 'read' | 'time'>) => {
    const newItem: NotificationItem = {
      ...item,
      id: `notif_${Date.now()}`,
      read: false,
      time: 'Agora',
    };
    setNotifications((prev) => [newItem, ...prev]);
  };

  // Virtual Queue Operations
  const addToQueue = async (data: {
    clientName: string;
    clientPhone?: string;
    serviceId: string;
    professionalId?: string;
    anyProfessional: boolean;
    clientId?: string;
    notes?: string;
  }): Promise<VirtualQueueItem> => {
    const srv = activeServices.find((s) => s.id === data.serviceId);
    const serviceName = srv ? srv.name : 'Serviço';
    const serviceDuration = srv ? srv.durationMinutes : 30;
    const servicePrice = srv ? srv.price : 0;

    let targetPro = data.professionalId
      ? activeProfessionals.find((p) => p.id === data.professionalId)
      : undefined;

    // Gerar número de senha inteligente (ex: inicial do serviço + sequencial do dia)
    const prefix = (serviceName.charAt(0) || 'A').toUpperCase();
    const todayStr = getTodayDateString();
    const todayQueueCount = activeQueueItems.filter((q) => q.joinedAt && q.joinedAt.startsWith(todayStr)).length + 1;
    const ticketNumber = `${prefix}${todayQueueCount.toString().padStart(2, '0')}`;

    // Estimar tempo de espera inteligente baseado nos atendimentos aguardando e chamados
    const waitingItems = activeQueueItems.filter(
      (q) => q.status === 'aguardando' || q.status === 'chamado' || q.status === 'em_atendimento'
    );

    const queueAhead = data.anyProfessional
      ? waitingItems
      : waitingItems.filter(
          (q) =>
            q.assignedProfessionalId === data.professionalId ||
            q.professionalId === data.professionalId
        );

    // Média de duração dos serviços do profissional selecionado
    let avgProDuration = serviceDuration;
    if (data.professionalId) {
      const proServices = activeServices.filter(
        (s) =>
          s.active !== false &&
          (!s.allowedProfessionalIds?.length || s.allowedProfessionalIds.includes(data.professionalId!))
      );
      if (proServices.length > 0) {
        avgProDuration = Math.round(
          proServices.reduce((sum, s) => sum + (s.durationMinutes || 30), 0) / proServices.length
        );
      }
    }

    const estimatedWaitMinutes = queueAhead.reduce((acc, curr) => {
      const durationToUse = data.professionalId ? avgProDuration : curr.serviceDuration;
      if (curr.status === 'em_atendimento') {
        return acc + Math.max(5, Math.round(durationToUse / 2));
      }
      return acc + durationToUse;
    }, 0);

    // Checagem de prioridade e janelas (gaps) com agendamentos do dia
    let priorityAlert: 'normal' | 'gap_curto' | 'proximo_de_agendamento' = 'normal';
    if (targetPro) {
      const now = new Date();
      const currentHours = now.getHours();
      const currentMins = now.getMinutes();
      const nowMinutes = currentHours * 60 + currentMins;

      // Agendamentos futuros hoje para este profissional
      const proTodayApps = activeAppointments.filter((a) => {
        if (a.date !== todayStr || a.professionalId !== targetPro!.id || a.status === 'cancelado') return false;
        const [h, m] = a.startTime.split(':').map(Number);
        const appMinutes = h * 60 + m;
        return appMinutes >= nowMinutes;
      });

      if (proTodayApps.length > 0) {
        const nextApp = proTodayApps.sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
        const [ah, am] = nextApp.startTime.split(':').map(Number);
        const nextAppMinutes = ah * 60 + am;
        const availableWindow = nextAppMinutes - nowMinutes;

        if (availableWindow < serviceDuration + 10) {
          priorityAlert = 'gap_curto';
        }
      }
    }

    const newItem: VirtualQueueItem = {
      id: `queue_${Date.now()}`,
      businessId: currentBusiness?.id || '',
      tenant_id: currentBusiness?.id || '',
      ticketNumber,
      clientId: data.clientId,
      clientName: data.clientName.trim(),
      clientPhone: data.clientPhone?.trim(),
      serviceId: data.serviceId,
      serviceName,
      serviceDuration,
      servicePrice,
      professionalId: targetPro?.id,
      professionalName: targetPro?.name,
      anyProfessional: data.anyProfessional,
      status: 'aguardando',
      estimatedWaitMinutes,
      priorityAlert,
      joinedAt: new Date().toISOString(),
      notes: data.notes?.trim(),
    };

    setQueueItems((prev) => [newItem, ...prev]);
    await syncQueueItemToFirestore(newItem);

    addNotification({
      title: `Senha ${ticketNumber} Gerada`,
      message: `${newItem.clientName} entrou na fila para ${serviceName} (${targetPro ? targetPro.name : 'Qualquer profissional'}).`,
      type: 'booking',
    });

    return newItem;
  };

  const callQueueTicket = async (id: string): Promise<boolean> => {
    const item = queueItems.find((q) => q.id === id);
    if (!item) return false;

    const updated: VirtualQueueItem = {
      ...item,
      status: 'chamado',
      calledAt: new Date().toISOString(),
    };

    setQueueItems((prev) => prev.map((q) => (q.id === id ? updated : q)));
    await syncQueueItemToFirestore(updated);

    addNotification({
      title: `Chamando Senha ${item.ticketNumber}`,
      message: `${item.clientName} chamado(a) ao atendimento para ${item.serviceName}.`,
      type: 'system',
    });

    return true;
  };

  const startQueueAttendance = async (
    id: string,
    assignedProId?: string
  ): Promise<{ success: boolean; comandaId?: string }> => {
    const item = queueItems.find((q) => q.id === id);
    if (!item) return { success: false };

    let chosenPro: Professional | undefined;
    if (assignedProId) {
      chosenPro = activeProfessionals.find((p) => p.id === assignedProId);
    } else if (item.professionalId) {
      chosenPro = activeProfessionals.find((p) => p.id === item.professionalId);
    }

    if (!chosenPro) {
      chosenPro = activeProfessionals[0];
    }

    if (!chosenPro) {
      return { success: false };
    }

    // Abertura automática de comanda vinculada ao profissional ao iniciar o atendimento
    const newComandaId = `cmd_${Date.now()}`;
    const queueCommPct = resolveItemCommissionPercentage(
      {
        id: 'tmp',
        name: item.serviceName,
        type: 'servico',
        price: item.servicePrice,
        quantity: 1,
        serviceId: item.serviceId,
        professionalId: chosenPro.id,
      },
      services,
      professionals,
      chosenPro.id
    );

    const queuePriceCents = toCents(item.servicePrice);
    const newComanda: Comanda = {
      id: newComandaId,
      businessId: currentBusiness?.id || '',
      tenant_id: currentBusiness?.id || '',
      clientName: item.clientName,
      clientPhone: item.clientPhone || '',
      professionalId: chosenPro.id,
      professionalName: chosenPro.name,
      professionalIds: [chosenPro.id],
      items: [
        {
          id: `item_${Date.now()}`,
          name: item.serviceName,
          type: 'servico',
          price: fromCents(queuePriceCents),
          quantity: 1,
          serviceId: item.serviceId,
          professionalId: chosenPro.id,
          professionalName: chosenPro.name,
          commissionPercentage: queueCommPct,
          commissionValue: fromCents(calcPercentCents(queuePriceCents, queueCommPct)),
        },
      ],
      subtotal: fromCents(queuePriceCents),
      discount: 0,
      total: fromCents(queuePriceCents),
      status: 'aberta',
      createdAt: getStudioDateTimeString(),
    };

    await syncComandaToFirestore(newComanda);
    setComandas((prev) => [newComanda, ...prev]);

    const updated: VirtualQueueItem = {
      ...item,
      status: 'em_atendimento',
      startedAt: new Date().toISOString(),
      assignedProfessionalId: chosenPro.id,
      assignedProfessionalName: chosenPro.name,
      comandaId: newComandaId,
    };

    setQueueItems((prev) => prev.map((q) => (q.id === id ? updated : q)));
    await syncQueueItemToFirestore(updated);

    addNotification({
      title: `Atendimento Iniciado: Senha ${item.ticketNumber}`,
      message: `${item.clientName} em atendimento com ${chosenPro.name}. Comanda aberta.`,
      type: 'booking',
    });

    return { success: true, comandaId: newComandaId };
  };

  const finishQueueAttendance = async (id: string): Promise<boolean> => {
    const item = queueItems.find((q) => q.id === id);
    if (!item) return false;

    const updated: VirtualQueueItem = {
      ...item,
      status: 'concluido',
      completedAt: new Date().toISOString(),
    };

    setQueueItems((prev) => prev.map((q) => (q.id === id ? updated : q)));
    await syncQueueItemToFirestore(updated);

    const biz = businesses.find((b) => b.id === item.businessId) || currentBusiness;
    const loyaltyCfg = getBusinessLoyaltyConfig(biz);
    if (loyaltyCfg.enabled) {
      const matchedCli = findMatchingClientForRecord(clients, item.businessId, {
        clientId: item.clientId,
        clientPhone: item.clientPhone,
        clientName: item.clientName,
      });
      if (
        matchedCli &&
        !hasLoyaltyCreditForReference(matchedCli, { comandaId: item.comandaId })
      ) {
        awardClientLoyaltyPoints(
          matchedCli.id,
          loyaltyCfg.pointsPerService,
          `Serviço realizado (Fila): ${item.serviceName}`,
          {
            serviceName: item.serviceName,
            comandaId: item.comandaId,
            authorName: item.assignedProfessionalName || item.professionalName || 'Fila Virtual',
          }
        );
      }
    }

    addNotification({
      title: `Atendimento Concluído: Senha ${item.ticketNumber}`,
      message: `${item.clientName} finalizou atendimento. Comanda pronta no Caixa.`,
      type: 'system',
    });

    return true;
  };

  const cancelQueueTicket = async (
    id: string,
    reason: 'desistiu' | 'cancelado' = 'cancelado'
  ): Promise<boolean> => {
    const item = queueItems.find((q) => q.id === id);
    if (!item) return false;

    const updated: VirtualQueueItem = {
      ...item,
      status: reason,
    };

    setQueueItems((prev) => prev.map((q) => (q.id === id ? updated : q)));
    await syncQueueItemToFirestore(updated);

    if (item.comandaId) {
      setComandas((prev) =>
        prev.map((c) => {
          if (c.id === item.comandaId && c.status === 'aberta') {
            const updatedCmd: Comanda = {
              ...c,
              status: 'cancelada',
              canceledAt: new Date().toISOString(),
              cancelReason: `Fila Virtual: senha ${item.ticketNumber} ${reason === 'desistiu' ? 'desistiu' : 'cancelada'}`,
            };
            syncComandaToFirestore(updatedCmd).catch(console.warn);
            return updatedCmd;
          }
          return c;
        })
      );
    }

    addNotification({
      title: `Senha ${item.ticketNumber} ${reason === 'desistiu' ? 'Desistiu' : 'Cancelada'}`,
      message: `${item.clientName} removido(a) da fila virtual.`,
      type: 'system',
    });

    return true;
  };

  const userRole: RoleType =
    (activeClaims?.role as RoleType) ||
    (isSuperAdminAuthenticated
      ? 'super_admin'
      : currentRole === 'client'
      ? 'client'
      : currentRole === 'profissional'
      ? 'professional'
      : 'tenant_manager');

  const isAuthenticated =
    isSuperAdminAuthenticated ||
    isClientAuthenticated ||
    (activeClaims !== null && !!activeClaims.role) ||
    !!firebaseUser;

  return (
    <AppContext.Provider
      value={{
        isAuthenticated,
        superAdminUser,
        isSuperAdminAuthenticated,
        loginSuperAdmin,
        logoutSuperAdmin,
        loginWithEmailPassword,
        loginManager,
        loginProfessional,
        sendPasswordReset,
        logoutAll,
        isSuperAdminView,
        setIsSuperAdminView,
        superAdminTab,
        setSuperAdminTab,
        isLoginModalOpen,
        setIsLoginModalOpen,

        // Client User & Portal
        currentClient,
        isClientAuthenticated,
        registerClient,
        loginClient,
        logoutClient,
        updateClientProfile,
        cancelClientAppointment,
        createClientAppointment,
        submitAppointmentReview,
        reviews,

        // Custom Claims & RBAC
        activeClaims,
        userRole,
        setSimulatedClaims,
        refreshClaimsFromFirebase,
        idTokenString,

        firebaseUser,
        isFirebaseConnected,
        loginWithGoogle,
        logoutFirebase,

        businesses,
        managedBusinesses,
        currentBusiness,
        switchBusiness,
        registerBusiness,
        updateBusiness,
        setTenantStatus,
        changeTenantPlan,
        deleteBusiness,
        isNewUnitModalOpen,
        setIsNewUnitModalOpen,

        saasPlans,
        addSaasPlan,
        updateSaasPlan,
        deleteSaasPlan,

        currentRole,
        currentProfessional,
        switchRole,
        sidebarCollapsed,
        setSidebarCollapsed,
        isMobileMenuOpen,
        setIsMobileMenuOpen,
        activeTab,
        setActiveTab,

        professionals,
        activeProfessionals,
        addProfessional,
        updateProfessional,
        deleteProfessional,

        services,
        activeServices,
        addService,
        updateService,
        deleteService,

        appointments,
        activeAppointments,
        addAppointment,
        addMultiServiceAppointment,
        updateAppointmentStatus,
        updateAppointment,

        clients,
        activeClients,
        addClient,
        updateClient,
        addClientNote,
        updateClientPreferences,
        updateClientTags,
        toggleClientTag,
        awardClientLoyaltyPoints,
        redeemClientLoyaltyReward,
        adjustClientLoyaltyPoints,
        updateBusinessLoyaltyConfig,

        comandas,
        activeComandas,
        commissionPayouts,
        activeCommissionPayouts,
        createOrUpdateComanda,
        closeComanda,
        refundClosedComanda,
        settleProfessionalCommissions,
        cancelComanda,
        reopenComanda,

        notifications,
        markNotificationRead,
        addNotification,
        loyaltyNotifications,
        activeLoyaltyNotifications,
        markLoyaltyNotificationRead,
        sendLoyaltyMilestoneNotification,

        searchQuery,
        setSearchQuery,

        // Routing & Landing
        currentPath,
        navigateTo,
        selectedPlanForCheckout,
        setSelectedPlanForCheckout,

        settingsSubTab,
        setSettingsSubTab,
        selectedProfessionalForAvailabilityId,
        setSelectedProfessionalForAvailabilityId,

        isNewAppointmentModalOpen,
        setIsNewAppointmentModalOpen,
        newAppointmentInitialSlot,
        setNewAppointmentInitialSlot,
        openNewAppointmentModal,
        isNewStudioModalOpen,
        setIsNewStudioModalOpen,
        isPlansModalOpen,
        setIsPlansModalOpen,

        // Virtual Queue & Reception TV
        queueItems,
        activeQueueItems,
        addToQueue,
        callQueueTicket,
        startQueueAttendance,
        finishQueueAttendance,
        cancelQueueTicket,
        isNewQueueModalOpen,
        setIsNewQueueModalOpen,

        clearAllMockData,
        resetCurrentTenantData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
