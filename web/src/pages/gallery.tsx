import { ArrowLeft, ArrowRight, FolderPlus, GripVertical, Images, Pencil, Play, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Album, Media } from '../../../core/schema.ts';
import { api, src, upload, useLoad } from '../api';
import { num, t } from '../i18n';
import { useSpace } from '../shell';
import { ask, Badge, Btn, Drop, Empty, Film, go, Head, IconBtn, Input, Meter, Modal, say, useAct, Wait } from '../ui';

export function Gallery() {
  const { reload: refresh } = useSpace(), { data, error, reload, set } = useLoad<{ albums: Album[]; media: Media[]; limit: number | null }>('/gallery');
  const [album, setAlbum] = useState(''), [sending, setSending] = useState(''), [open, setOpen] = useState<string | null>(null), [form, setForm] = useState<Album | 'new' | null>(null), [drag, setDrag] = useState('');
  if (!data) return <Wait error={error} retry={reload} />;
  const { albums, media, limit } = data, shown = media.filter((m) => !album || m.album_id === album), full = limit !== null && media.length >= limit, current = albums.find((a) => a.id === album);
  const again = async () => { await Promise.all([reload(), refresh()]); };
  const act = async (f: () => Promise<unknown>, text?: string) => { try { await f(); if (text) say(text); } catch (e) { say(e); } await again(); };
  const add = async (files: File[]) => {
    let ok = 0;
    for (const [i, file] of files.entries()) { const label = `${t('Envoi…')} ${i + 1}/${files.length}`; setSending(label); try { const r = await upload(file, 'media', (p) => setSending(`${label}, ${Math.round(p * 100)} %`)); await api('POST', '/media', { url: r.ref, size: r.size, kind: r.kind, name: file.name.slice(0, 200), album_id: album || null }); ok++; } catch (e) { say(e); if ((e as { code?: string }).code === 'plan') break; } }
    setSending(''); await again(); if (ok) say(ok === 1 ? t('Fichier ajouté') : t('{n} fichiers ajoutés', { n: ok }));
  };
  /** Moves one item next to another, shows it at once, then saves the order. */
  const place = (id: string, to: number) => {
    const ids = shown.map((m) => m.id), from = ids.indexOf(id);
    if (from < 0 || to < 0 || to >= ids.length || from === to) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    const spots = shown.map((m) => m.position), next = media.map((m) => (ids.includes(m.id) ? { ...m, position: spots[ids.indexOf(m.id)] } : m)).sort((a, b) => a.position - b.position);
    set({ ...data, media: next });
    api('PUT', '/media/order', { ids }).catch((e) => { say(e); void reload(); });
  };
  const remove = async (m: Media) => { if (await ask({ title: t('Supprimer ce média ?'), text: t('Il disparaît de votre galerie. Cette action est définitive.'), action: t('Supprimer'), danger: true })) { setOpen(null); await act(() => api('DELETE', `/media/${m.id}`), t('Supprimé')); } };
  const index = shown.findIndex((m) => m.id === open), seen = shown[index];
  return <>
    <Head title={t('Galerie média')} text={t('Montrez vos vraies réalisations. Glissez une photo pour changer l’ordre.')}><div style={{ width: 230 }}><p className="small" style={{ marginBottom: 6, color: 'var(--encre)' }}>{limit === null ? t('{n} médias', { n: num(media.length) }) : t('{n} médias sur {max}', { n: num(media.length), max: num(limit) })}</p>{limit !== null && <Meter value={media.length} max={limit} />}</div></Head>
    <div className="row between"><div className="chips"><button type="button" className="chip" aria-pressed={!album} onClick={() => setAlbum('')}>{t('Tous')} ({num(media.length)})</button>{albums.map((a) => <button key={a.id} type="button" className="chip" aria-pressed={album === a.id} onClick={() => setAlbum(a.id)}>{a.name} ({num(media.filter((m) => m.album_id === a.id).length)})</button>)}</div>
      <div className="row">{current && <><Btn look="sm" icon={Pencil} onClick={() => setForm(current)}>{t('Renommer')}</Btn><Btn look="sm danger" icon={Trash2} onClick={async () => { if (await ask({ title: t('Supprimer l’album « {name} » ?', { name: current.name }), text: t('Les photos restent dans votre galerie.'), action: t('Supprimer'), danger: true })) { setAlbum(''); await act(() => api('DELETE', `/albums/${current.id}`), t('Supprimé')); } }}>{t('Supprimer')}</Btn></>}<Btn look="sm" icon={FolderPlus} onClick={() => setForm('new')}>{t('Nouvel album')}</Btn></div></div>
    {full ? <div className="note ambre"><span className="grow">{t('Votre galerie est pleine pour ce plan.')}</span><Btn look="main sm" onClick={() => go('abonnement')}>{t('Voir les plans')}</Btn></div> : <Drop multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" label={current ? t('Ajouter dans « {name} »', { name: current.name }) : t('Ajouter des photos et des vidéos')} hint={t('Photos jusqu’en 4K, vidéos MP4 ou WebM jusqu’à 100 Mo')} busy={sending} onFiles={add} />}
    {shown.length ? <div className="shots">{shown.map((m, i) => <article key={m.id} className={`card shot ${drag === m.id ? 'drag' : ''}`} draggable onDragStart={(e) => { setDrag(m.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', m.id); }} onDragEnd={() => setDrag('')} onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={(e) => { if (drag) { e.preventDefault(); place(drag, i); setDrag(''); } }}>
      <button type="button" className="pic" aria-label={`${t('Ouvrir')} ${m.name}`} onClick={() => setOpen(m.id)}>{m.kind === 'video' ? <><Film url={m.url} /><span className="play"><Play /></span></> : <img src={src(m.url)} alt="" loading="lazy" draggable={false} />}{m.is_cover && <Badge tone="or" icon={Star}>{t('Couverture')}</Badge>}</button>
      <div><IconBtn icon={ArrowLeft} className="flip" label={t('Avancer')} disabled={i === 0} onClick={() => place(m.id, i - 1)} /><IconBtn icon={ArrowRight} className="flip" label={t('Reculer')} disabled={i === shown.length - 1} onClick={() => place(m.id, i + 1)} />{m.kind === 'image' && !m.is_cover ? <IconBtn icon={Star} label={t('Choisir comme couverture')} onClick={() => act(() => api('POST', `/media/${m.id}/cover`), t('Couverture de la galerie changée'))} /> : <span className="icon muted" aria-hidden><GripVertical size={18} /></span>}<IconBtn icon={Trash2} label={t('Supprimer')} onClick={() => remove(m)} /></div></article>)}</div>
      : <div className="card"><Empty icon={Images} title={t('Cet album est vide')} text={t('Ajoutez des photos de vos derniers événements : les clients les regardent en premier.')} /></div>}
    {seen && <Modal look="full" title={seen.name || t('Aperçu')} onClose={() => setOpen(null)} footer={<><IconBtn icon={ArrowLeft} className="flip" label={t('Précédent')} disabled={index === 0} onClick={() => setOpen(shown[index - 1].id)} /><span className="num">{num(index + 1)} / {num(shown.length)}</span><IconBtn icon={ArrowRight} className="flip" label={t('Suivant')} disabled={index === shown.length - 1} onClick={() => setOpen(shown[index + 1].id)} /><select className="in" style={{ width: 210, marginInlineStart: 'auto' }} aria-label={t('Album')} value={seen.album_id ?? ''} onChange={(e) => act(() => api('PATCH', `/media/${seen.id}`, { album_id: e.target.value || null }), t('Album changé'))}><option value="">{t('Sans album')}</option>{albums.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select><Btn look="danger" icon={Trash2} onClick={() => remove(seen)}>{t('Supprimer')}</Btn></>}><div className="view-photo">{seen.kind === 'video' ? <Film key={seen.id} url={seen.url} controls /> : <img src={src(seen.url)} alt={seen.name} />}</div></Modal>}
    {form && <AlbumForm old={form === 'new' ? null : form} onClose={() => setForm(null)} onDone={reload} />}
  </>;
}
function AlbumForm({ old, onClose, onDone }: { old: Album | null; onClose: () => void; onDone: () => Promise<void> }) {
  const [name, setName] = useState(old?.name ?? ''), { busy, fields, run } = useAct();
  const save = () => run(async () => { await api(old ? 'PATCH' : 'POST', old ? `/albums/${old.id}` : '/albums', { name }); await onDone(); say(t('Album enregistré')); onClose(); });
  return <Modal title={old ? t('Renommer l’album') : t('Nouvel album')} onClose={onClose} footer={<><Btn onClick={onClose}>{t('Annuler')}</Btn><Btn look="main" busy={busy} onClick={save}>{t('Enregistrer')}</Btn></>}><Input label={t('Nom de l’album')} value={name} error={fields.name} autoFocus onText={setName} onKeyDown={(e) => { if (e.key === 'Enter') void save(); }} /></Modal>;
}
