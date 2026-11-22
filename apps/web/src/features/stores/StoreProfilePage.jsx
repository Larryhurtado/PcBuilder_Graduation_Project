import { componentCategories } from '@hw/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError, getErrorMessage } from '../../shared/api/client.js';
import { PLATFORM_NAME } from '../../shared/config.js';
import { copyText } from '../../shared/lib/clipboard.js';
import { formatLocation, formatPhone } from '../../shared/lib/format.js';
import { categoryLabels } from '../../shared/lib/specs.js';
import ButtonLink from '../../shared/ui/ButtonLink.jsx';
import CategoryIcon from '../../shared/ui/CategoryIcon.jsx';
import Container from '../../shared/ui/Container.jsx';
import ErrorNotice from '../../shared/ui/ErrorNotice.jsx';
import Icon from '../../shared/ui/Icon.jsx';
import SearchField from '../../shared/ui/SearchField.jsx';
import StoreWhatsAppLink from '../../shared/ui/StoreWhatsAppLink.jsx';
import Toast from '../../shared/ui/Toast.jsx';
import { useBuildStore } from '../builder/store.js';
import CatalogCard, { CatalogCardSkeleton } from '../catalog/CatalogCard.jsx';
import StoreAvatar from '../../shared/ui/StoreAvatar.jsx';
import { describeHours } from '../seller-portal/settings.js';
import { useStore, useStoreOffers } from './queries.js';
import { OFFER_SORTS, useStoreOfferFilters } from './useStoreOfferFilters.js';

const gridClass = 'grid grid-cols-1 gap-space-md sm:grid-cols-2 lg:grid-cols-3';

function Breadcrumb({ name }) {
  return (
    <nav aria-label="Ruta de navegación" className="text-body-sm text-on-surface-variant">
      <ol className="flex flex-wrap items-center gap-x-2">
        <li>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center hover:text-on-surface hover:underline md:min-h-0"
          >
            Inicio
          </Link>
        </li>
        <li aria-hidden="true" className="text-outline-variant">
          /
        </li>
        <li>
          <Link
            to="/tiendas"
            className="inline-flex min-h-11 items-center hover:text-on-surface hover:underline md:min-h-0"
          >
            Tiendas
          </Link>
        </li>
        {name && (
          <>
            <li aria-hidden="true" className="text-outline-variant">
              /
            </li>
            <li aria-current="page" className="text-on-surface">
              {name}
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}

/**
 * Tarjeta de información del encabezado: ícono en un círculo, el dato principal destacado y el
 * detalle debajo. `tone="ok"` es la del comercio verificado.
 */
function InfoCard({ icon, label, title, tone = 'default', as: Tag = 'div', children, ...props }) {
  const ok = tone === 'ok';
  return (
    <Tag
      {...props}
      className="flex flex-col gap-space-sm rounded-2xl border border-outline-variant/50 bg-surface p-space-md"
    >
      <div className="flex items-center gap-space-sm">
        <span
          aria-hidden="true"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
            ok ? 'bg-compatible/12 text-compatible' : 'bg-surface-container-high text-primary'
          }`}
        >
          <Icon name={icon} className="text-[22px]" />
        </span>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">{label}</p>
      </div>
      <p className="min-w-0 text-headline-sm leading-snug text-on-surface">{title}</p>
      <div className="min-w-0 space-y-1 text-body-sm text-on-surface-variant">{children}</div>
    </Tag>
  );
}

/** Día de la semana de hoy en hora de Colombia, con la clave del contrato (`monday`…). */
const todayKey = () =>
  new Date()
    .toLocaleDateString('en-US', { weekday: 'long', timeZone: 'America/Bogota' })
    .toLowerCase();

/** Tarjeta del horario de atención: lo de hoy destacado y la semana completa debajo. */
function HoursCard({ hours }) {
  const today = todayKey();
  const todayRow = hours.rows.find((row) => row.key === today);
  const title = todayRow ? (
    todayRow.text === 'Cerrado' ? (
      'Hoy cerrado'
    ) : (
      <>
        Hoy <span className="tnum">{todayRow.text}</span>
      </>
    )
  ) : (
    'Horario de atención'
  );
  return (
    <InfoCard
      icon="schedule"
      label="Horario de atención"
      title={title}
      aria-label="Horario de atención"
    >
      {hours.rows.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-space-sm gap-y-0.5">
          {hours.rows.map((row) => (
            <div key={row.key} className="contents">
              <dt className={row.key === today ? 'font-semibold text-on-surface' : undefined}>
                {row.label}
              </dt>
              <dd className={`tnum ${row.key === today ? 'font-semibold text-on-surface' : ''}`}>
                {row.text}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {hours.notes && <p className="pt-space-xs">{hours.notes}</p>}
    </InfoCard>
  );
}

/** Tarjeta con el correo y el sitio web de la tienda, si los publicó. */
function ContactCard({ email, website }) {
  const host = website ? website.replace(/^https?:\/\//i, '').replace(/\/$/, '') : null;
  return (
    <InfoCard icon="alternate_email" label="Contacto" title={email ?? host}>
      {email && (
        <p>
          <a href={`mailto:${email}`} className="text-primary hover:underline">
            Escribir un correo
          </a>
        </p>
      )}
      {website && (
        <p>
          <a
            href={website}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary hover:underline"
          >
            {email ? host : 'Visitar el sitio web'}
            <Icon name="open_in_new" className="text-[16px]" />
          </a>
        </p>
      )}
    </InfoCard>
  );
}

/** Enlace a un mapa con la dirección de la tienda (se abre en otra pestaña). */
const mapUrl = (store) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    [store.name, store.address, store.commercialCenter, store.city, 'Colombia']
      .filter(Boolean)
      .join(', '),
  )}`;

function ProfileHeader({ store, onShare }) {
  const phone = formatPhone(store.whatsappE164);
  const location = formatLocation(store);
  const hasPlace = Boolean(store.commercialCenter || store.address || location);
  const hours = describeHours(store.openingHours);

  return (
    <div className="space-y-space-lg rounded-2xl bg-surface-container p-space-md lg:p-space-lg">
      <div className="flex flex-col justify-between gap-space-md lg:flex-row lg:items-start">
        <div className="space-y-space-md">
          <div className="flex items-start gap-space-md">
            <StoreAvatar
              name={store.name}
              logoUrl={store.logoUrl}
              className="h-16 w-16 rounded-2xl text-headline-sm"
            />
            <div className="min-w-0 space-y-1">
              <h1 className="text-headline-lg-mobile text-on-surface md:text-headline-lg">
                {store.name}
              </h1>
              <span className="inline-flex items-center gap-1 rounded bg-compatible/12 px-2 py-0.5 text-[11px] font-medium text-compatible">
                <Icon name="verified" className="text-[13px]" />
                Comercio verificado
              </span>
            </div>
          </div>

          {store.description && (
            <p className="max-w-3xl text-body-md text-on-surface-variant">{store.description}</p>
          )}
        </div>

        <div className="flex flex-wrap gap-space-xs lg:justify-end">
          <StoreWhatsAppLink store={store} className="px-5" />
          <button
            type="button"
            onClick={onShare}
            className="flex h-11 items-center gap-2 rounded-xl border border-outline-variant px-4 text-label-md text-on-surface transition-colors hover:bg-surface-variant motion-reduce:transition-none"
          >
            <Icon name="share" className="text-[18px]" />
            Compartir perfil
          </button>
        </div>
      </div>

      <div className="grid gap-space-md md:grid-cols-3">
        {hasPlace && (
          <InfoCard
            icon="location_on"
            label="Ubicación"
            title={store.commercialCenter || location || store.address}
          >
            {store.commercialCenter && store.address && <p>{store.address}</p>}
            {!store.commercialCenter && store.address && location && <p>{store.address}</p>}
            {store.commercialCenter && location && <p>{location}</p>}
            <a
              href={mapUrl(store)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-space-xs inline-flex min-h-11 items-center gap-1 text-label-md text-primary hover:underline md:min-h-0"
            >
              Ver en el mapa
              <Icon name="open_in_new" className="text-[16px]" />
            </a>
          </InfoCard>
        )}

        <InfoCard
          icon="chat"
          label="WhatsApp"
          title={phone ? <span className="tnum">{phone}</span> : 'No disponible'}
        >
          {phone ? (
            <p>Escríbele directo a la tienda y confirma la disponibilidad antes de ir.</p>
          ) : (
            <p>Esta tienda aún no publicó un número de contacto.</p>
          )}
        </InfoCard>

        {hours && <HoursCard hours={hours} />}

        {(store.contactEmail || store.website) && (
          <ContactCard email={store.contactEmail} website={store.website} />
        )}

        <InfoCard
          as="aside"
          aria-label="Resumen de la tienda"
          icon="verified_user"
          tone="ok"
          label="Comercio verificado"
          title={
            <span className="tnum">
              {store.offersCount}{' '}
              <span className="text-label-md text-secondary">
                {store.offersCount === 1 ? 'oferta activa' : 'ofertas activas'}
              </span>
            </span>
          }
        >
          <p>Confirmamos que el comercio existe. No garantizamos el cumplimiento de sus ofertas.</p>
        </InfoCard>
      </div>
    </div>
  );
}

function EmptyState({ hasFilters, onClear }) {
  return (
    <div className="flex flex-col items-center gap-space-sm rounded-2xl bg-surface-container px-space-md py-space-2xl text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface text-secondary">
        <Icon name="search_off" className="text-[28px]" />
      </span>
      <h3 className="text-headline-sm text-on-surface">
        {hasFilters
          ? 'Esta tienda no tiene ofertas con esos filtros'
          : 'Esta tienda no tiene ofertas activas'}
      </h3>
      <p className="max-w-md text-body-sm text-on-surface-variant">
        {hasFilters
          ? 'Prueba con otra categoría o con otra búsqueda.'
          : 'Vuelve pronto o explora otras tiendas verificadas.'}
      </p>
      {hasFilters ? (
        <button
          type="button"
          onClick={onClear}
          className="mt-space-xs h-11 rounded-xl bg-primary-container px-6 text-label-md text-on-primary-container transition-colors hover:bg-primary-container/90"
        >
          Quitar los filtros
        </button>
      ) : (
        <ButtonLink to="/tiendas" variant="secondary">
          Ver otras tiendas
        </ButtonLink>
      )}
    </div>
  );
}

/** Perfil público de una tienda (/tiendas/:id): datos de contacto y su catálogo de ofertas. */
export default function StoreProfilePage() {
  const { id } = useParams();
  const storeQuery = useStore(id);
  const { filters, update, clear } = useStoreOfferFilters();
  const offersQuery = useStoreOffers(id, filters);
  const parts = useBuildStore((state) => state.parts);
  const setPart = useBuildStore((state) => state.setPart);

  const [toast, setToast] = useState(null);
  const closeToast = useCallback(() => setToast(null), []);

  const store = storeQuery.data;

  useEffect(() => {
    document.title = `${store?.name ?? 'Tienda'} · ${PLATFORM_NAME}`;
  }, [store?.name]);

  const handleSearch = useCallback((q) => update({ q }, { replace: true }), [update]);

  /** Copia el enlace público del perfil de la tienda. */
  const handleShare = useCallback(async () => {
    const copied = await copyText(`${window.location.origin}/tiendas/${id}`);
    setToast(
      copied
        ? { message: 'Enlace del perfil copiado.' }
        : {
            tone: 'error',
            message: 'No se pudo copiar el enlace. Cópialo desde la barra del navegador.',
          },
    );
  }, [id]);

  const handleAdd = useCallback(
    (offer) => {
      const previous = parts[offer.component.category];
      setPart(offer);
      setToast({
        message: previous
          ? `${offer.component.displayName} reemplazó a ${previous.component.displayName} en tu armado.`
          : `${offer.component.displayName} se agregó a tu armado.`,
        showBuilder: true,
      });
    },
    [parts, setPart],
  );

  const offers = useMemo(
    () => offersQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [offersQuery.data],
  );
  const hasFilters = Boolean(filters.category || filters.q);
  const refreshing = offersQuery.isPlaceholderData;

  if (storeQuery.isPending) {
    return (
      <Container size="wide" className="space-y-space-lg py-space-lg">
        <Breadcrumb />
        <div
          role="status"
          aria-label="Cargando tienda"
          className="h-72 animate-pulse rounded-2xl bg-surface-container motion-reduce:animate-none"
        />
      </Container>
    );
  }

  if (storeQuery.isError) {
    const notFound = storeQuery.error instanceof ApiError && storeQuery.error.status === 404;
    return (
      <Container size="wide" className="space-y-space-lg py-space-lg">
        <Breadcrumb />
        {notFound ? (
          <div className="flex flex-col items-start gap-space-md rounded-2xl bg-surface-container p-space-xl">
            <Icon name="storefront" className="text-[32px] text-secondary" />
            <h1 className="text-headline-md text-on-surface">Esta tienda no está disponible</h1>
            <p className="max-w-xl text-body-md text-on-surface-variant">
              Puede que el enlace esté roto o que la tienda ya no figure entre los comercios
              verificados.
            </p>
            <ButtonLink to="/tiendas" variant="primary">
              Ver todas las tiendas
            </ButtonLink>
          </div>
        ) : (
          <ErrorNotice
            message={getErrorMessage(storeQuery.error)}
            onRetry={() => storeQuery.refetch()}
          />
        )}
      </Container>
    );
  }

  const chip = (value, label) => (
    <button
      key={value || 'all'}
      type="button"
      aria-pressed={(filters.category ?? '') === value}
      onClick={() => update({ category: value })}
      className="flex min-h-11 items-center gap-1.5 rounded-full bg-surface-container px-4 text-label-md text-on-surface-variant transition-colors hover:bg-surface-variant aria-pressed:bg-primary-container aria-pressed:text-on-primary-container"
    >
      {value && <CategoryIcon category={value} className="h-4 w-4" />}
      {label}
    </button>
  );

  return (
    <Container size="wide" className="space-y-space-lg py-space-lg">
      <Breadcrumb name={store.name} />
      <ProfileHeader store={store} onShare={handleShare} />

      <section aria-labelledby="catalogo-tienda-title" className="space-y-space-md">
        <div className="space-y-1">
          <h2 id="catalogo-tienda-title" className="text-headline-md text-on-surface">
            Ofertas de la tienda
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            Precios publicados por {store.name}. Contacta directamente a la tienda por WhatsApp.
          </p>
        </div>

        <div className="space-y-space-sm rounded-2xl bg-surface-container p-space-sm">
          <div className="flex flex-col gap-space-sm md:flex-row md:items-center">
            <SearchField
              initial={filters.q ?? ''}
              label="Buscar en el inventario de la tienda"
              placeholder={`Buscar en ${store.name}`}
              onSearch={handleSearch}
            />
            <label className="flex items-center gap-2 text-label-md text-on-surface-variant">
              <span className="hidden sm:inline">Ordenar:</span>
              <select
                value={filters.sort}
                onChange={(event) => update({ sort: event.target.value })}
                aria-label="Ordenar ofertas de la tienda"
                className="h-12 w-full rounded-xl border border-outline-variant bg-surface px-3 text-body-sm text-on-surface focus:border-primary-container focus:outline-none focus:ring-3 focus:ring-primary-container/25 md:w-48"
              >
                {OFFER_SORTS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div
            role="group"
            aria-label="Filtrar por categoría"
            className="flex flex-wrap gap-space-xs"
          >
            {chip('', 'Todas')}
            {componentCategories.map((category) => chip(category, categoryLabels[category]))}
          </div>
        </div>

        <div aria-busy={refreshing} className="space-y-space-md">
          {offersQuery.isPending && (
            <div className={gridClass} role="status" aria-label="Cargando ofertas">
              {Array.from({ length: 6 }, (_, index) => (
                <CatalogCardSkeleton key={index} />
              ))}
            </div>
          )}

          {offersQuery.isError && (
            <ErrorNotice
              message={getErrorMessage(offersQuery.error)}
              onRetry={() => offersQuery.refetch()}
            />
          )}

          {offersQuery.isSuccess && offers.length === 0 && (
            <EmptyState hasFilters={hasFilters} onClear={clear} />
          )}

          {offers.length > 0 && (
            <>
              <p role="status" className="tnum text-body-sm text-on-surface-variant">
                Mostrando {offers.length} {offers.length === 1 ? 'oferta' : 'ofertas'}
                {offersQuery.hasNextPage ? ' (hay más)' : ''}
              </p>
              <ul
                className={`${gridClass} transition-opacity motion-reduce:transition-none ${
                  refreshing ? 'opacity-60' : ''
                }`}
              >
                {offers.map((offer) => {
                  const inBuild = parts[offer.component.category]?.offerId === offer.offerId;
                  return (
                    <li key={offer.offerId} className="list-none">
                      <CatalogCard
                        offer={offer}
                        inBuild={inBuild}
                        replaces={Boolean(parts[offer.component.category]) && !inBuild}
                        onAdd={handleAdd}
                      />
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {offersQuery.hasNextPage && (
            <button
              type="button"
              onClick={() => offersQuery.fetchNextPage()}
              disabled={offersQuery.isFetchingNextPage}
              className="h-12 w-full rounded-xl border border-outline-variant text-label-md text-on-surface transition-colors hover:bg-surface-variant disabled:opacity-60"
            >
              {offersQuery.isFetchingNextPage ? 'Cargando…' : 'Cargar más ofertas'}
            </button>
          )}
        </div>
      </section>

      <section
        aria-labelledby="politica-title"
        className="flex flex-col justify-between gap-space-md rounded-2xl bg-surface-container p-space-md md:flex-row md:items-center"
      >
        <div className="flex items-start gap-space-sm">
          <Icon name="verified_user" className="mt-0.5 text-[24px] text-secondary" />
          <div>
            <h2 id="politica-title" className="text-headline-sm text-on-surface">
              Tiendas verificadas
            </h2>
            <p className="max-w-2xl text-body-sm text-on-surface-variant">
              Cada comercio envía sus documentos y un administrador los revisa antes de publicar
              ofertas. Los precios y la disponibilidad los define cada tienda.
            </p>
          </div>
        </div>
        <ButtonLink to="/tiendas" variant="secondary">
          Ver otros comercios
        </ButtonLink>
      </section>

      {toast && (
        <Toast message={toast.message} tone={toast.tone} onClose={closeToast}>
          {toast.showBuilder && (
            <Link
              to="/armador"
              className="flex min-h-11 shrink-0 items-center rounded-lg px-3 text-label-sm text-primary transition-colors hover:bg-surface"
            >
              Ver armador
            </Link>
          )}
        </Toast>
      )}
    </Container>
  );
}
