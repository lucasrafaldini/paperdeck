// A BCP-47-ish language code backed by a file in `locales/`. Kept as a string so
// contributors can add a language by dropping in a JSON file — no code changes.
export type SupportedLanguage = string

export type LanguagePreference = SupportedLanguage | 'system'

// Visual themes for the control panel (never the e-ink render).
export const THEME_IDS = ['midnight', 'daylight', 'glass', 'solar', 'solar-night', 'nord', 'paper'] as const
export type ThemeId = (typeof THEME_IDS)[number]
export type ThemePreference = ThemeId | 'system'

export interface RuntimeInfo {
  appCommit: string
  appVersion: string
  baseUrl: string
  configured: boolean
  imageUrl: string
  lastRender: RenderResult | null
  outputPath: string
  renderIntervalSeconds: number
  systemLanguage: SupportedLanguage
}

export interface RenderResult {
  outputPath: string
  updatedAt: string
}

export interface KindleDevice {
  id: string
  name: string
  ip: string
  port: number
  user: string
  notes?: string
  battery?: number | null
  isCharging?: boolean
  lastSeen?: number | null
}

export interface DashboardConfig {
  dashboardTitle?: string
  dashboardUrl: string
  kindleFullRefreshEvery: number
  kindleIp: string
  kindlePasswordSaved: boolean
  kindlePort: number
  kindleRefreshInterval: number
  kindleUser: string
  kindleWifiRetryEvery: number
  language: LanguagePreference
  pictureInPicture: boolean
  pictureInPictureScale: number
  setupComplete: boolean
  theme: ThemePreference
  kindleDevices?: KindleDevice[]
  activeKindleId?: string
}

export interface DashboardConfigInput {
  dashboardTitle?: string
  dashboardUrl: string
  kindleFullRefreshEvery: number
  kindleIp: string
  kindlePassword?: string
  kindlePort: number
  kindleRefreshInterval: number
  kindleUser: string
  kindleWifiRetryEvery: number
  kindleDevices?: KindleDevice[]
  activeKindleId?: string
}

export interface AuthSourceStatus {
  detailKey: string
  detailVars?: Record<string, string>
  hintKey?: string
  label: string
  name: string
  ok: boolean
}

export interface AuthStatus {
  checkedAt: string
  ok: boolean
  sources: AuthSourceStatus[]
}

export type AuthLoginTool = 'claude' | 'codex'

export interface KindleStatus {
  canInstall: boolean
  checkedAt: string
  connected: boolean
  detail: string
  fbink: boolean
  hotfix: boolean
  initctl: boolean
  jailbroken: boolean
  mntroot: boolean
  mntus: boolean
  model: string | null
}

export interface KindleCandidate {
  ip: string
  port: number
  hostname: string | null
  banner: string | null
  likelyKindle: boolean
}

export interface KindleScanResult {
  scannedAt: string
  subnets: string[]
  candidates: KindleCandidate[]
  error?: string
}

export interface KindleConnectionTarget {
  ip: string
  port: number
  user: string
  name?: string
  // Optional: empty means "reuse the saved password / SSH key".
  password?: string
}

export interface KindleConnectResult {
  status: KindleStatus
  // Present only when the SSH check succeeded and the device was saved.
  config: DashboardConfig | null
}

export interface KindleScriptStatus {
  backendReachable: boolean
  enabled: boolean
  installed: boolean
  output: string
  running: boolean
}

export interface KindleInstallResult {
  config: DashboardConfig
  output: string
  status: KindleScriptStatus
}

export interface WidgetItem {
  id: string
  name: string
}

export type WidgetOptionsMap = Record<string, Record<string, boolean>>

export interface CustomSite {
  id: string
  name: string
  url: string
}

export interface DashboardBlock {
  id: string
  tool: string
  width: 'half' | 'full'
  height?: 'compact' | 'standard' | 'tall'
  /** Colunas ocupadas na grade de 12 (editor na tela). Tem prioridade sobre `width`. */
  w?: number
  /** Linhas ocupadas na grade (editor na tela). Tem prioridade sobre `height`. */
  h?: number
  options?: Record<string, boolean>
  siteId?: string
}

export interface DashboardLayoutConfig {
  mode: 'preset' | 'custom'
  blocks: DashboardBlock[]
}

export interface DashboardHeaderConfig {
  showDate: boolean
  showTime: boolean
  showBattery: boolean
  text: string
}

export interface DashboardWidgetsConfig {
  dashboardTitle?: string
  header?: DashboardHeaderConfig
  activeWidgets: string[]
  availableWidgets: WidgetItem[]
  widgetOptions?: WidgetOptionsMap
  layout?: DashboardLayoutConfig
  customSites?: CustomSite[]
}

export interface ActiveNotification {
  message: string
  expiresAt: number
  createdAt: string
}

export interface ScheduledNotification {
  id: string
  message: string
  durationSec: number
  scheduledFor: number
  createdAt: string
}

export interface KindleLiveInfo {
  battery: number | null
  isCharging: boolean
  lastSeen: number | null
  clientIp: string | null
  devices?: Record<string, {
    clientIp: string
    battery: number | null
    isCharging: boolean
    lastSeen: number | null
  }>
}

export interface DashboardApi {
  checkAuth: () => Promise<AuthStatus>
  checkKindle: () => Promise<KindleStatus>
  scanKindles: () => Promise<KindleScanResult>
  connectKindle: (target: KindleConnectionTarget) => Promise<KindleConnectResult>
  setTheme: (theme: ThemePreference) => Promise<DashboardConfig>
  getKindleScriptStatus: () => Promise<KindleScriptStatus>
  getRuntimeInfo: () => Promise<RuntimeInfo>
  getConfig: () => Promise<DashboardConfig>
  installKindle: () => Promise<KindleInstallResult>
  setLanguage: (language: LanguagePreference) => Promise<DashboardConfig>
  setDashboardTitle: (title: string) => Promise<DashboardConfig>
  setPictureInPicture: (enabled: boolean) => Promise<DashboardConfig>
  setPictureInPictureScale: (scale: number) => Promise<DashboardConfig>
  startKindleScript: () => Promise<KindleScriptStatus>
  stopKindleScript: () => Promise<KindleScriptStatus>
  uninstallKindle: () => Promise<KindleInstallResult>
  openLogin: (tool: AuthLoginTool) => Promise<void>
  openRepo: () => Promise<void>
  renderNow: () => Promise<RenderResult>
  saveConfig: (config: DashboardConfigInput) => Promise<DashboardConfig>
  getWidgets: () => Promise<DashboardWidgetsConfig>
  saveWidgets: (activeWidgets: string[]) => Promise<DashboardWidgetsConfig>
  saveWidgetOptions: (widgetOptions: WidgetOptionsMap) => Promise<DashboardWidgetsConfig>
  saveLayout: (layout: DashboardLayoutConfig, extra?: { activeWidgets?: string[]; widgetOptions?: WidgetOptionsMap; customSites?: CustomSite[]; dashboardTitle?: string }) => Promise<DashboardWidgetsConfig>
  saveCustomSites: (sites: CustomSite[]) => Promise<DashboardWidgetsConfig>
  petAction: (action: string, payload?: Record<string, unknown>) => Promise<unknown>
  getPetState: () => Promise<unknown>
  getNotification: () => Promise<ActiveNotification | null>
  sendNotification: (message: string, durationSec?: number) => Promise<ActiveNotification | null>
  clearNotification: () => Promise<void>
  getScheduledNotifications: () => Promise<ScheduledNotification[]>
  scheduleNotification: (message: string, scheduledFor: number, durationSec?: number) => Promise<ScheduledNotification>
  cancelScheduledNotification: (id: string) => Promise<void>
  getKindleLive: () => Promise<KindleLiveInfo>
  quit: () => Promise<void>
  onOpenPanel: (callback: () => void) => () => void
  onOpenSettings: (callback: () => void) => () => void
  onOpenWidgets: (callback: () => void) => () => void
  onOpenTamagotchi: (callback: () => void) => () => void
  onOpenNotify: (callback: () => void) => () => void
  onPipChanged: (callback: (enabled: boolean) => void) => () => void
  onRenderCompleted: (callback: (result: RenderResult) => void) => () => void
}

