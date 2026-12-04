const FSI = '\u2068';
const PDI = '\u2069';

/** Keeps a name, number or date inside a sentence of the other direction from reordering the words around it. */
export const isolate = (text: string): string => `${FSI}${text}${PDI}`;
