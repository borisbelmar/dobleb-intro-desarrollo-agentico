import type { AstroComponentFactory } from 'astro/runtime/server/index.js';

/** Nombre visible de cada carpeta src/slides/NN-slug/. Una carpeta sin entrada aquí rompe el build. */
const SECTIONS: Record<string, string> = {
  '00-apertura': 'Apertura',
  '01-bases': 'Bases',
  '02-capas': 'Mapa de capas',
  '03-modelos': 'Modelos y proveedores',
  '04-asistentes': 'La era de los asistentes',
  '05-agentes': 'La era de los agentes',
  '06-anatomia': 'Anatomía de un agente',
  '07-contexto': 'Gestión del contexto',
  '08-arneses': 'Arneses',
  '09-brujula': 'Brújula',
};

const modules = import.meta.glob<AstroComponentFactory>('../slides/*/*.astro', { eager: true, import: 'default' });

/** Slides ordenadas por ruta: renombrar archivos o carpetas es reordenar. */
export const slides = Object.entries(modules)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, Component]) => {
    const dir = path.split('/').at(-2)!;
    const section = SECTIONS[dir];
    if (!section) throw new Error(`Carpeta de slides sin nombre en SECTIONS: ${dir}`);
    return { Component, section, kicker: `${dir.slice(0, 2)} // ${section}` };
  });
