import type { OfflineQrMode, Settings } from '@/lib/contracts';
import type { ShareCode } from './api-types';

const modes: Array<{ value: OfflineQrMode; icon: string; title: string; text: string }> = [
  { value: 'off', icon: '🌐', title: 'Solo QR online', text: 'La carta completa con fotos y pedidos. Requiere internet.' },
  { value: 'hybrid', icon: '🎨', title: 'Carta con diseño', text: 'Colores, íconos y buscador. La carta viaja dentro del QR; tras la primera visita abre 100 % sin internet.' },
  { value: 'text', icon: '📝', title: 'Carta de texto', text: 'Abre sin datos ni Wi-Fi en cualquier celular. La cámara la muestra como texto con emojis.' },
  { value: 'both', icon: '✨', title: 'Ambas', text: 'Imprime los dos: diseño para la mayoría y texto de respaldo para quien no tenga datos.' },
];

export function OfflineQrSettings({ settings, setSettings, enabled, dirty, busy, onSave }: {
  settings: Settings;
  setSettings: (value: Settings) => void;
  enabled: boolean;
  dirty: boolean;
  busy: boolean;
  onSave: () => void;
}) {
  const current = settings.offlineQr || 'off';
  return (
    <section className="card settings-section offline-qr-settings">
      <div className="offline-qr-heading">
        <span className="offline-qr-icon" aria-hidden="true">📶</span>
        <div>
          <h2>QR sin internet</h2>
          <p className="muted">Sin router, sin servidor en el local y sin datos precargados: la carta publicada se guarda dentro del propio código QR.</p>
        </div>
      </div>
      {!enabled ? (
        <div className="notice warning">El administrador todavía no ha habilitado el QR sin internet para este restaurante.</div>
      ) : (
        <>
          <div className="offline-mode-grid" role="radiogroup" aria-label="Tipo de QR sin internet">
            {modes.map((mode) => (
              <label key={mode.value} className={`offline-mode ${current === mode.value ? 'selected' : ''}`}>
                <input type="radio" name="offline-qr-mode" value={mode.value} checked={current === mode.value} onChange={() => setSettings({ ...settings, offlineQr: mode.value })} />
                <span className="offline-mode-icon" aria-hidden="true">{mode.icon}</span>
                <strong>{mode.title}</strong>
                <small>{mode.text}</small>
              </label>
            ))}
          </div>
          <label className="check-label">
            <input type="checkbox" disabled={current === 'off'} checked={settings.offlineQrDescriptions !== false} onChange={(e) => setSettings({ ...settings, offlineQrDescriptions: e.target.checked })} />
            Incluir descripciones cortas (solo si caben todos los platos)
          </label>
          <p className="muted">Un QR admite unos 2 KB: no caben fotos, por eso cada plato recibe un ícono según su nombre. Si la carta es muy grande se incluyen primero los platos de cada categoría y el panel te indica cuántos entraron. Vuelve a generar e imprimir el QR cuando cambies precios.</p>
          <button className="btn primary" disabled={!dirty || busy} onClick={onSave}>
            {busy ? 'Guardando…' : dirty ? 'Guardar configuración' : 'Guardado ✓'}
          </button>
        </>
      )}
    </section>
  );
}

const kinds: Record<ShareCode['kind'], { tone: string; icon: string; call: string }> = {
  web: { tone: 'online', icon: '🌐', call: 'Escanea para ver el menú' },
  'offline-hybrid': { tone: 'hybrid', icon: '📶', call: 'Escanea: funciona aunque no tengas internet' },
  'offline-text': { tone: 'text', icon: '📝', call: '¿Sin datos? Escanea y lee la carta' },
};

export function QrCodeCard({ code, name, wifi, onDownload }: { code: ShareCode; name: string; wifi?: { name: string; text: string } | null; onDownload: () => void }) {
  const kind = kinds[code.kind] || kinds.web;
  const partial = code.included !== undefined && code.total !== undefined && code.included < code.total;
  return (
    <article className={`qr-card qr-card-${kind.tone}`}>
      <span className="qr-ribbon"><span aria-hidden="true">{kind.icon}</span> {code.label}</span>
      <h2>{name}</h2>
      <picture><img className="qr-image" src={`data:image/svg+xml,${encodeURIComponent(code.svg)}`} alt={`${code.label} de ${name}`} /></picture>
      <strong>{kind.call}</strong>
      {code.kind === 'web' ? <small>{code.payload}</small> : <small>{code.subtitle}</small>}
      {code.kind !== 'web' && (
        <div className="qr-facts no-print">
          <span>{code.included} de {code.total} platos</span>
          <span>{(code.bytes / 1024).toFixed(1)} KB</span>
          <span>Imprimir ≥ 9 cm</span>
        </div>
      )}
      {partial && <p className="qr-partial no-print">La carta es más grande que un QR: se incluyeron los primeros platos de cada categoría. Desactiva descripciones o publica menos platos para incluir todos.</p>}
      {code.kind === 'web' && wifi && <div className="wifi-print-only"><strong>{wifi.name}</strong><p>{wifi.text}</p></div>}
      <div className="qr-card-actions no-print">
        {code.kind === 'offline-hybrid' && <a className="btn" href={code.payload} target="_blank" rel="noopener noreferrer">Probar carta</a>}
        <button className="btn" onClick={onDownload}>Descargar SVG</button>
      </div>
    </article>
  );
}
