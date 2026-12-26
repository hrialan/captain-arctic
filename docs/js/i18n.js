// French and English. Every text sits next to its translation: tr('Bonjour', 'Hello').
let lang = 'fr';

export const getLang = () => lang;
export const setLang = (value) => { lang = value === 'en' ? 'en' : 'fr'; };
export const tr = (fr, en) => (lang === 'en' ? en : fr);
export const locale = () => tr('fr-FR', 'en-GB');

// Places are identified by their French name everywhere in the code, and translated on display.
const ENGLISH = {
  'Port-Louis': 'Port Louis', 'Le Cap': 'Cape Town', Lisbonne: 'Lisbon',
  'Océan Indien': 'Indian Ocean', 'Atlantique Sud': 'South Atlantic', 'Atlantique Nord': 'North Atlantic', 'Mer de Norvège': 'Norwegian Sea',
  'Mer de Barents': 'Barents Sea', 'Mer du Groenland': 'Greenland Sea', 'Afrique du Sud': 'South Africa', Groenland: 'Greenland', Islande: 'Iceland',
  Norvège: 'Norway', Sénégal: 'Senegal', 'Cercle polaire': 'Arctic Circle', 'Tropique du Cancer': 'Tropic of Cancer', Équateur: 'Equator',
  'Tropique du Capricorne': 'Tropic of Capricorn',
};
export const placeName = (name) => tr(name, ENGLISH[name] ?? name);
