import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { PLATFORM_NAME } from '../../shared/config.js';
import { notify } from '../../shared/notices.js';
import { useSession } from '../../shared/session/useSession.js';
import { getErrorMessage } from '../../shared/api/client.js';
import ConfirmDialog from '../../shared/ui/ConfirmDialog.jsx';
import ErrorNotice from '../../shared/ui/ErrorNotice.jsx';
import Icon from '../../shared/ui/Icon.jsx';
import { useComponent } from '../product/queries.js';
import StepComponent, { ComponentCard } from './StepComponent.jsx';
import StepConditions from './StepConditions.jsx';
import StepPhotos from './StepPhotos.jsx';
import StepReview from './StepReview.jsx';
import {
  draftFromOffer,
  emptyDraft,
  photosFromOffer,
  progressPercent,
  STEPS,
  stepErrors,
  toEditBody,
  toOfferBody,
} from './publish.js';
import { useMyStore, usePublishOffer, useSellerOffers, useVerificationStatus } from './queries.js';
import { describeVerification, PUBLISH_BLOCKED_MESSAGE, TONES } from './verification.js';

/**
 * Publicar una oferta (/vendedor/publicar) o, con `?editar=<id>`, editar una ya publicada con todo
 * precargado. Para editar primero se espera la lista de ofertas del vendedor.
 */
export default function PublishPage() {
  const { user } = useSession();
  const [params] = useSearchParams();
  const editId = params.get('editar');
  const offers = useSellerOffers(editId ? user?.id : undefined);

  if (!editId) return <PublishWizard />;
  if (offers.isError) {
    return (
      <div className="mx-auto w-full max-w-[85rem] p-space-md lg:p-space-lg">
        <ErrorNotice message={getErrorMessage(offers.error)} onRetry={offers.refetch} />
      </div>
    );
  }
  if (!offers.data) {
    return (
      <div
        role="status"
        aria-label="Cargando la oferta"
        className="mx-auto h-96 w-full max-w-[85rem] animate-pulse rounded-2xl bg-surface-container-low"
      />
    );
  }
  const offer = offers.data.find((item) => item.offerId === editId);
  if (!offer) {
    return (
      <div className="mx-auto flex w-full max-w-[85rem] flex-col items-start gap-space-sm p-space-md lg:p-space-lg">
        <h1 className="text-headline-md text-on-surface">No encontramos esa oferta</h1>
        <p className="text-body-md text-on-surface-variant">
          Puede que ya no exista o que no sea de tu negocio.
        </p>
        <Link
          to="/vendedor/inventario"
          className="inline-flex h-11 items-center rounded-xl bg-primary-container px-6 text-label-md text-on-primary-container"
        >
          Volver al inventario
        </Link>
      </div>
    );
  }
  return <PublishWizard key={offer.offerId} offer={offer} />;
}

/** Asistente de 4 pasos; con `offer` edita esa oferta (producto y condición quedan fijos). */
function PublishWizard({ offer }) {
  const { user } = useSession();
  const navigate = useNavigate();
  const verification = useVerificationStatus(user?.id);
  const store = useMyStore(user?.id);
  const publish = usePublishOffer(user?.id);

  const editing = Boolean(offer);
  const [step, setStep] = useState(editing ? 1 : 0);
  const [reached, setReached] = useState(editing ? 3 : 0);
  const [draft, setDraft] = useState(() => (offer ? draftFromOffer(offer) : emptyDraft));
  const [errors, setErrors] = useState({});
  const [photos, setPhotos] = useState(() => (offer ? photosFromOffer(offer) : []));
  // Cómo estaba todo al abrir, para saber si "Cancelar" pierde algo
  const [initial] = useState(() => ({
    draft: JSON.stringify(draft),
    photos: photos.map((photo) => photo.id).join('|'),
  }));
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const dirty =
    JSON.stringify(draft) !== initial.draft ||
    photos.map((photo) => photo.id).join('|') !== initial.photos;
  const cancel = () => (dirty ? setConfirmingCancel(true) : navigate('/vendedor/inventario'));
  const body = useRef(null);
  const firstRender = useRef(true);
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  const component = useComponent(draft.componentId);
  const approved = verification.data?.status === 'approved';
  const locked = Boolean(verification.data) && !approved;
  const tone = verification.data ? describeVerification(verification.data) : null;

  useEffect(() => {
    document.title = `${editing ? 'Editar oferta' : 'Publicar producto'} · ${PLATFORM_NAME}`;
  }, [editing]);

  // Al cambiar de paso, el foco pasa al título del paso para quien usa lector de pantalla o teclado
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const heading = body.current?.querySelector('h2');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [step]);

  // Libera las vistas previas al salir
  useEffect(
    () => () => {
      for (const photo of photosRef.current) {
        if (!photo.existing && photo.previewUrl && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(photo.previewUrl);
        }
      }
    },
    [],
  );

  const change = (patch) => {
    setDraft((current) => ({ ...current, ...patch }));
    setErrors({});
  };

  const goTo = (next) => {
    setStep(next);
    setReached((current) => Math.max(current, next));
    window.scrollTo?.({ top: 0 });
  };

  const next = () => {
    if (editing && step === 0) return goTo(1);
    const found = stepErrors(step, draft);
    setErrors(found);
    if (Object.keys(found).length === 0) goTo(step + 1);
  };

  const back = () => goTo(step - 1);

  const updatePhoto = (id, patch) =>
    setPhotos((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  // Editar un borrador: se puede seguir guardando como borrador o publicarlo
  const editingDraft = editing && offer.status === 'draft';
  const [mode, setMode] = useState('publish');

  const submit = (nextMode = 'publish') => {
    setMode(nextMode);
    const asDraft = nextMode === 'draft';
    const body = editing ? toEditBody(draft, offer) : toOfferBody(draft);
    publish.mutate(
      {
        body: !editing && asDraft ? { ...body, draft: true } : body,
        photos,
        onPhoto: updatePhoto,
        original: offer,
        activate: editingDraft && !asDraft,
      },
      {
        onSuccess: (saved) => {
          const name = saved.component.displayName;
          notify({
            message: asDraft
              ? `${name}: borrador guardado. Publícalo cuando quieras desde tu inventario.`
              : `${name} ${editing && !editingDraft ? 'se actualizó.' : 'se publicó en tu inventario.'}`,
          });
          navigate('/vendedor/inventario');
        },
      },
    );
  };

  const percent = progressPercent(step);
  const showSide = step < 3 && Boolean(draft.componentId) && step > 0;

  return (
    <div className="mx-auto w-full max-w-[85rem] space-y-space-lg p-space-md lg:p-space-lg">
      <header className="flex flex-col justify-between gap-space-md lg:flex-row lg:items-end">
        <div className="space-y-space-xs">
          <nav aria-label="Ruta" className="text-label-sm uppercase tracking-wider text-outline">
            Portal B2B / Catálogo canónico /{' '}
            <span className="text-primary">{editing ? 'Editar oferta' : 'Nueva oferta'}</span>
          </nav>
          <h1 className="text-headline-lg-mobile text-on-surface md:text-headline-lg">
            {editing ? 'Editar oferta' : 'Publicar nueva oferta'}
          </h1>
          <p className="max-w-2xl text-body-md text-on-surface-variant">
            {editing
              ? 'Cambia el precio, la garantía, las notas o las fotos. El producto y su condición no se pueden cambiar: para eso publica otra oferta.'
              : 'Vincula tu inventario físico al catálogo canónico de componentes, con verificación de compatibilidad automática.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-space-sm">
          {tone && (
            <Link
              to="/vendedor/verificacion"
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-label-md ${TONES[tone.tone].chip}`}
            >
              <Icon name={TONES[tone.tone].icon} className="text-[18px]" />
              {tone.chip}
            </Link>
          )}
          <button
            type="button"
            onClick={cancel}
            disabled={publish.isPending}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-outline-variant px-4 text-label-md text-on-surface transition-colors hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Icon name="close" className="text-[18px]" />
            {editing ? 'Cancelar edición' : 'Cancelar'}
          </button>
        </div>
      </header>

      {locked && (
        <div
          role="note"
          className="flex flex-col gap-space-sm rounded-2xl bg-[color-mix(in_srgb,var(--color-unverifiable)_10%,var(--color-surface-container))] p-space-md sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-space-sm">
            <Icon name="gavel" className="mt-0.5 text-[22px] text-unverifiable" />
            <div className="space-y-1">
              <p className="text-label-md text-on-surface">Publicación de inventario restringida</p>
              <p className="text-body-sm text-on-surface-variant">{PUBLISH_BLOCKED_MESSAGE}.</p>
            </div>
          </div>
          <Link
            to="/vendedor/verificacion"
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-outline-variant px-5 text-label-md text-on-surface transition-colors hover:bg-surface-container-high"
          >
            Ver estado de verificación
            <Icon name="arrow_forward" className="text-[18px]" />
          </Link>
        </div>
      )}

      <section aria-label="Progreso del alta" className="space-y-space-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="text-label-sm uppercase tracking-wider text-on-surface-variant">
            {editing ? 'Proceso de edición de la oferta' : 'Proceso de alta de producto'}
          </p>
          <p className="tnum text-label-md text-primary">{percent}% completado</p>
        </div>
        <div
          role="progressbar"
          aria-label={editing ? 'Avance de la edición' : 'Avance del alta de producto'}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1.5 overflow-hidden rounded-full bg-surface-container-high"
        >
          <div
            className="h-full rounded-full bg-primary-container transition-[width] duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
        <ol className="grid gap-space-xs sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((item, index) => {
            const active = index === step;
            const done = index < step;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={index > reached || locked}
                  aria-current={active ? 'step' : undefined}
                  onClick={() => goTo(index)}
                  className={`flex w-full items-center gap-space-sm rounded-xl px-space-md py-space-sm text-left transition-colors disabled:cursor-not-allowed ${
                    active
                      ? 'bg-primary-container text-on-primary-container'
                      : done
                        ? 'bg-surface-container text-on-surface hover:bg-surface-container-high'
                        : 'bg-surface-container-low text-outline'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-code-metric ${
                      active
                        ? 'bg-on-primary-container text-primary-container'
                        : done
                          ? 'bg-compatible/20 text-compatible'
                          : 'bg-surface-container-highest text-outline'
                    }`}
                  >
                    {done ? <Icon name="check" className="text-[16px]" /> : index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-label-sm uppercase tracking-wider opacity-80">
                      Paso {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="block truncate text-label-md">{item.label}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <div
        className={`grid gap-space-lg lg:items-start ${showSide ? 'lg:grid-cols-[minmax(0,1fr)_20rem]' : ''}`}
      >
        <fieldset
          disabled={locked}
          ref={body}
          className={`min-w-0 rounded-2xl bg-surface-container p-space-md md:p-space-lg ${
            locked ? 'opacity-50' : ''
          }`}
        >
          {step === 0 && (
            <StepComponent
              draft={draft}
              errors={errors}
              onChange={change}
              onNext={next}
              readOnly={editing}
            />
          )}
          {step === 1 && (
            <StepConditions
              draft={draft}
              errors={errors}
              onChange={change}
              onNext={next}
              onBack={back}
              componentName={component.data?.displayName ?? ''}
              conditionLocked={editing}
            />
          )}
          {step === 2 && (
            <StepPhotos photos={photos} onChange={setPhotos} onNext={next} onBack={back} />
          )}
          {step === 3 && component.data && (
            <StepReview
              component={component.data}
              draft={draft}
              photos={photos}
              storeName={store.data?.tradeName ?? 'Tu negocio'}
              publishing={publish.isPending}
              error={publish.error}
              onPublish={() => submit('publish')}
              onSaveDraft={() => submit('draft')}
              mode={mode}
              isDraft={editingDraft}
              onBack={back}
              onEdit={() => goTo(editing ? 1 : 0)}
              editing={editing}
            />
          )}
        </fieldset>

        {showSide && (
          <aside aria-label="Componente vinculado" className="space-y-space-sm">
            <h2 className="text-label-sm uppercase tracking-wider text-on-surface-variant">
              Datos técnicos heredados
            </h2>
            <ComponentCard componentId={draft.componentId} compact />
            <p className="text-body-sm text-outline">
              Las reglas de compatibilidad se aplican automáticamente en el armador de tus clientes.
            </p>
          </aside>
        )}
      </div>

      <p className="border-t border-outline-variant/40 pt-space-md text-body-sm text-outline">
        Base de datos taxonómica suministrada bajo licencia abierta BuildCores OpenDB (CC BY-NC-SA
        4.0).
      </p>

      <ConfirmDialog
        open={confirmingCancel}
        title="¿Descartar los cambios?"
        message={
          editing
            ? 'Los cambios que hiciste en esta oferta no se guardarán.'
            : 'La oferta que empezaste a publicar no se guardará.'
        }
        confirmLabel="Descartar cambios"
        danger
        onConfirm={() => navigate('/vendedor/inventario')}
        onClose={() => setConfirmingCancel(false)}
      />
    </div>
  );
}
