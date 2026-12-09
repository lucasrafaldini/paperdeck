import { useEffect, useRef, useState } from 'react'
import type { DashboardWidgetsConfig, WidgetOptionsMap } from '../../../shared/types'
import { ActionButton } from '../components/ActionButton'
import { Icon } from '../components/Icon'
import type { Translator } from '../i18n'

interface WidgetsViewProps {
  onSaved: (message: string) => void
  onError: (error: string) => void
  t: Translator
}

const WIDGET_DESCRIPTIONS: Record<string, { desc: string; icon: string }> = {
  claude: {
    desc: 'Uso da assinatura Claude Desktop / CLI (5h e 7d) com resets em tempo real.',
    icon: '🤖',
  },
  antigravity: {
    desc: 'Google DeepMind Antigravity AI, sessões ativas e projetos do Brain.',
    icon: '🧠',
  },
  macstats: {
    desc: 'Métricas do sistema: uso de CPU, memória RAM, temperatura da CPU/SSD e uptime.',
    icon: '💻',
  },
  storage: {
    desc: 'Todos os drives conectados (NVMe, SSD, HD, pendrive, cartão) com uso e espaço livre, detectados automaticamente.',
    icon: '💾',
  },
  network: {
    desc: 'Velocidade de download (em destaque) e upload em tempo real, interface ativa, IP local e histórico recente.',
    icon: '📶',
  },
  tamagotchi: {
    desc: 'Mascote virtual (Tamagotchi) para cuidar no Kindle com fome, felicidade e energia.',
    icon: '🐱',
  },
  sitescraper: {
    desc: 'Monitor e leitor de manchetes recentes dos seus sites favoritos (via RSS ou Web Scraping).',
    icon: '🌐',
  },
  omnirouter: {
    desc: 'Roteamento multi-LLM (tokens, custo em USD, requisições e modelos mais usados).',
    icon: '🌐',
  },
  applemusic: {
    desc: 'Música tocando no Mac, artista, álbum e barra de progresso.',
    icon: '🎵',
  },
  chaosmachine: {
    desc: 'Servidor remoto Linux via SSH (load average, RAM usada, uptime).',
    icon: '🖥️',
  },
  codex: {
    desc: 'OpenAI Codex CLI, tokens utilizados e limites de uso.',
    icon: '⚡',
  },
  opencode: {
    desc: 'Estatísticas do OpenCode local (sessões, mensagens, tokens, cache e modelos Ollama).',
    icon: '💻',
  },
}

const WIDGET_OPTIONS_SCHEMA: Record<string, { id: string; label: string; default: boolean }[]> = {
  claude: [
    { id: 'bar5h', label: 'Barra de uso de 5 horas', default: true },
    { id: 'bar7d', label: 'Barra de uso de 7 dias', default: true },
    { id: 'resets', label: 'Horários de reinício de limite', default: true },
    { id: 'history7d', label: 'Gráfico histórico (7 dias)', default: false },
    { id: 'statusPill', label: 'Status da conta e assinatura', default: true },
  ],
  antigravity: [
    { id: 'bar5h', label: 'Barra de cota de 5 horas', default: true },
    { id: 'bar7d', label: 'Barra de cota de 7 dias', default: true },
    { id: 'resets', label: 'Horários de reinício de cota', default: true },
    { id: 'statsGrid', label: 'Métricas de conversas, projetos e passos', default: true },
    { id: 'historyChart', label: 'Gráfico histórico de atividade (7 dias)', default: false },
  ],
  macstats: [
    { id: 'cpuBar', label: 'Uso de CPU (%) com barra gráfica', default: true },
    { id: 'ramBar', label: 'Uso de Memória RAM (GB e %)', default: true },
    { id: 'temperature', label: 'Temperatura da CPU e do SSD', default: true },
    { id: 'uptime', label: 'Tempo de atividade (Uptime)', default: true },
    { id: 'sysInfo', label: 'Modelo do computador e versão do sistema', default: true },
  ],
  storage: [
    { id: 'showType', label: 'Tipo do drive (NVMe, SSD, HD, pendrive)', default: true },
    { id: 'showFree', label: 'Espaço livre de cada drive', default: true },
    { id: 'showSystem', label: 'Incluir o disco do sistema', default: true },
  ],
  network: [
    { id: 'showUpload', label: 'Velocidade de upload', default: true },
    { id: 'showChart', label: 'Gráfico de download (últimos 10 min)', default: true },
    { id: 'showPeak', label: 'Pico e média de download', default: true },
    { id: 'showInterface', label: 'Interface, IP local e velocidade do link', default: true },
    { id: 'showTotals', label: 'Total recebido/enviado desde o boot', default: true },
  ],
  tamagotchi: [
    { id: 'showSprite', label: 'Exibir mascote em pixel art', default: true },
    { id: 'showBars', label: 'Barras de fome, felicidade e energia', default: true },
    { id: 'showStatus', label: 'Frase de humor e status do dia', default: true },
  ],
  sitescraper: [
    { id: 'showDate', label: 'Exibir data das publicações', default: true },
  ],
  omnirouter: [
    { id: 'statGrid', label: 'Totais de tokens, custo USD, requisições e provedores', default: true },
    { id: 'topModels', label: 'Lista dos modelos mais usados', default: true },
    { id: 'pieChart', label: 'Gráfico pizza de distribuição por modelo', default: false },
    { id: 'historyChart', label: 'Gráfico de histórico de uso (7d / 15d / 30d)', default: false },
  ],
  chaosmachine: [
    { id: 'loadAvg', label: 'Load Average do processador', default: true },
    { id: 'ram', label: 'Uso de Memória RAM remota', default: true },
    { id: 'uptime', label: 'Tempo de atividade do servidor', default: true },
  ],
  applemusic: [
    { id: 'nowPlaying', label: 'Título da faixa e artista', default: true },
    { id: 'progressBar', label: 'Barra de progresso da música', default: true },
    { id: 'album', label: 'Nome do álbum', default: true },
  ],
  codex: [
    { id: 'limits', label: 'Limites e créditos disponíveis', default: true },
    { id: 'spend', label: 'Total gasto em USD e sessões ativas', default: true },
  ],
  opencode: [
    { id: 'modelInfo', label: 'Modelo configurado e status do processo', default: true },
    { id: 'statGrid', label: 'Grid com sessões, mensagens e tokens', default: true },
    { id: 'activeSession', label: 'Título da sessão mais recente', default: true },
    { id: 'quotas', label: 'Status e reset de limites (Free Tier / OpenCode Go)', default: true },
    { id: 'historyChart', label: 'Gráfico histórico de mensagens (7 dias)', default: true },
  ],
}

export function WidgetsView({ onSaved, onError, t }: WidgetsViewProps): React.JSX.Element {
  const [config, setConfig] = useState<DashboardWidgetsConfig | null>(null)
  const [activeList, setActiveList] = useState<string[]>([])
  const [options, setOptions] = useState<WidgetOptionsMap>({})
  const [expandedWidget, setExpandedWidget] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  useEffect(() => {
    let mounted = true
    window.dashboard
      .getWidgets()
      .then((cfg) => {
        if (!mounted) return
        setConfig(cfg)
        setActiveList(cfg.activeWidgets || ['claude', 'antigravity', 'macstats'])
        setOptions(cfg.widgetOptions || {})
      })
      .catch((err) => {
        if (!mounted) return
        onErrorRef.current(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })

    return () => {
      mounted = false
    }
  }, [])

  const toggleWidget = (id: string): void => {
    setActiveList((current) => {
      if (current.includes(id)) {
        if (current.length <= 1) return current
        return current.filter((item) => item !== id)
      }
      return [...current, id]
    })
  }

  const toggleOption = (widgetId: string, optionId: string): void => {
    setOptions((prev) => {
      const widgetOpts = { ...(prev[widgetId] || {}) }
      const schemaItem = (WIDGET_OPTIONS_SCHEMA[widgetId] || []).find((s) => s.id === optionId)
      const defaultVal = schemaItem ? schemaItem.default : true
      const currentVal = widgetOpts[optionId] !== undefined ? widgetOpts[optionId] : defaultVal
      widgetOpts[optionId] = !currentVal
      return { ...prev, [widgetId]: widgetOpts }
    })
  }

  const moveUp = (index: number): void => {
    if (index <= 0) return
    setActiveList((current) => {
      const next = [...current]
      const temp = next[index - 1]
      next[index - 1] = next[index]
      next[index] = temp
      return next
    })
  }

  const moveDown = (index: number): void => {
    if (index >= activeList.length - 1) return
    setActiveList((current) => {
      const next = [...current]
      const temp = next[index + 1]
      next[index + 1] = next[index]
      next[index] = temp
      return next
    })
  }

  const handleSave = async (): Promise<void> => {
    setSaving(true)
    try {
      await window.dashboard.saveWidgets(activeList)
      const updated = await window.dashboard.saveWidgetOptions(options)
      setConfig(updated)
      setActiveList(updated.activeWidgets)
      setOptions(updated.widgetOptions || {})
      onSaved(t('widgetsSaved'))
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  if (loading || !config) {
    return <div className="loading">{t('loading')}</div>
  }

  const available = config.availableWidgets || []
  const orderedAvailable = [
    ...activeList.map((id) => available.find((w) => w.id === id)).filter(Boolean),
    ...available.filter((w) => !activeList.includes(w.id)),
  ] as Array<{ id: string; name: string }>

  return (
    <div className="view-container">
      <section className="settings-section">
        <div className="settings-section-head">
          <span className="settings-section-eyebrow">Dashboard</span>
          <h2>{t('widgetsTitle')}</h2>
          <p className="settings-section-sub">
            Ative, reordene e personalize os dados e gráficos exibidos em cada bloco do Kindle.
          </p>
        </div>

        <div className="widgets-grid" style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '16px' }}>
          {orderedAvailable.map((widget) => {
            const isActive = activeList.includes(widget.id)
            const activeIndex = activeList.indexOf(widget.id)
            const meta = WIDGET_DESCRIPTIONS[widget.id] || { desc: '', icon: '📦' }
            const schema = WIDGET_OPTIONS_SCHEMA[widget.id] || []
            const isExpanded = expandedWidget === widget.id

            return (
              <div
                key={widget.id}
                className={`card-item ${isActive ? 'active' : ''}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  padding: '16px 20px',
                  background: 'var(--panel)',
                  borderRadius: '10px',
                  border: isActive ? '1px solid var(--accent)' : '1px solid var(--line)',
                  transition: 'border-color 0.15s',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1 }}>
                    <span style={{ fontSize: '24px', lineHeight: 1 }}>{meta.icon}</span>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <strong style={{ fontSize: '16px' }}>{widget.name}</strong>
                        <span
                          className={`status-pill ${isActive ? 'online' : 'offline'}`}
                          style={{ fontSize: '11px', padding: '2px 8px' }}
                        >
                          {isActive ? t('widgetsActive') : t('widgetsInactive')}
                        </span>
                      </div>
                      <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-dim)' }}>{meta.desc}</p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {isActive ? (
                      <>
                        <div style={{ display: 'flex', gap: '4px', marginRight: '6px' }}>
                          <button
                            type="button"
                            className="ghost ui-button"
                            style={{ minHeight: '32px', padding: '4px 8px' }}
                            disabled={activeIndex === 0}
                            onClick={() => moveUp(activeIndex)}
                            title={t('widgetsMoveUp')}
                          >
                            <span className="button-icon">
                              <Icon name="arrow-up" />
                            </span>
                          </button>
                          <button
                            type="button"
                            className="ghost ui-button"
                            style={{ minHeight: '32px', padding: '4px 8px' }}
                            disabled={activeIndex === activeList.length - 1}
                            onClick={() => moveDown(activeIndex)}
                            title={t('widgetsMoveDown')}
                          >
                            <span className="button-icon">
                              <Icon name="arrow-down" />
                            </span>
                          </button>
                        </div>

                        {schema.length > 0 && (
                          <button
                            type="button"
                            className={`ui-button ${isExpanded ? '' : 'ghost'}`}
                            style={{ minHeight: '32px', padding: '4px 10px', fontSize: '12px' }}
                            onClick={() => setExpandedWidget(isExpanded ? null : widget.id)}
                            title="Personalizar métricas"
                          >
                            <span className="button-icon">
                              <Icon name="slider" />
                            </span>
                            <span>Opções</span>
                          </button>
                        )}
                      </>
                    ) : null}

                    <ActionButton
                      icon={isActive ? 'check' : 'slider'}
                      className={isActive ? '' : 'ghost'}
                      onClick={() => toggleWidget(widget.id)}
                    >
                      {isActive ? t('widgetsActive') : t('widgetsInactive')}
                    </ActionButton>
                  </div>
                </div>

                {/* Sub-opções / Checkboxes de Métricas */}
                {schema.length > 0 && (
                  <div
                    style={{
                      marginTop: '14px',
                      paddingTop: '12px',
                      borderTop: '1px solid var(--line)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-soft)' }}>
                        Métricas e Gráficos Visíveis:
                      </span>
                      {!isActive && (
                        <span style={{ fontSize: '11px', color: 'var(--text-soft)', fontStyle: 'italic' }}>
                          ⚙️ Pré-configuração (Já entrará customizado ao ativar)
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
                      {schema.map((item) => {
                        const widgetOpts = options[widget.id] || {}
                        const isChecked = widgetOpts[item.id] !== undefined ? widgetOpts[item.id] : item.default

                        return (
                          <label
                            key={item.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              padding: '6px 10px',
                              borderRadius: '6px',
                              background: isChecked ? 'var(--panel-2)' : 'transparent',
                              border: isChecked ? '1px solid var(--line-2)' : '1px solid transparent',
                              fontSize: '13px',
                              cursor: 'pointer',
                              userSelect: 'none',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleOption(widget.id, item.id)}
                              style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                            />
                            <span>{item.label}</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'flex-end' }}>
          <ActionButton
            disabled={saving}
            icon="save"
            onClick={() => void handleSave()}
          >
            {saving ? t('saving') : t('widgetsSaveButton')}
          </ActionButton>
        </div>
      </section>
    </div>
  )
}

