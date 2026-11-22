import { createPortal } from 'react-dom';

/**
 * Contenido que solo existe al imprimir: se monta al final del <body> y la hoja de estilos de
 * impresión (index.css) oculta el resto de la página, así el papel (o el PDF) lleva únicamente
 * esto. En pantalla no se ve ni lo leen los lectores de pantalla (el contenido ya está en la
 * página en su versión interactiva).
 * @param {{ children: import('react').ReactNode }} props
 */
export default function PrintOnly({ children }) {
  return createPortal(
    <div className="print-only" aria-hidden="true">
      {children}
    </div>,
    document.body,
  );
}
