import { useEffect } from 'react';
import { PLATFORM_NAME } from '../../shared/config.js';
import BrandStrip from './BrandStrip.jsx';
import CategoriesSection from './CategoriesSection.jsx';
import FeaturedOffers from './FeaturedOffers.jsx';
import Hero from './Hero.jsx';
import VerifiedStores from './VerifiedStores.jsx';

/** Debe coincidir con el <title> de index.html. */
export const HOME_TITLE = `${PLATFORM_NAME} · Validador de compatibilidad de hardware`;

/** Inicio (/): acceso al asistente, categorías, ofertas destacadas y comercios verificados. */
export default function HomePage() {
  // Sin esto, el título conservaba el de la página anterior ("Ingresar · PcBuilder" tras iniciar sesión)
  useEffect(() => {
    document.title = HOME_TITLE;
  }, []);

  return (
    <>
      <Hero />
      <BrandStrip />
      <CategoriesSection />
      <FeaturedOffers />
      <VerifiedStores />
    </>
  );
}
