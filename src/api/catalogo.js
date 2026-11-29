// Endpoint in LETTURA (GET) della specifica pubblica "ZUCCHETTI HR API" 26.03.00.
// È l'allow list del server: un endpoint o un parametro che non è qui non parte.
export const VERSIONE_SPEC = '26.03.00';

const p = (obbligatorio = false, valori = null, descrizione = '') => ({ obbligatorio, valori, descrizione });
const DATA = 'data AAAA-MM-GG';

export const CATALOGO = {
  aziende: {
    path: '/companies', descrizione: 'Anagrafica aziende (type=address: domicilio fiscale).',
    parametri: { companyCode: p(), referenceDate: p(false, null, DATA), changedDate: p(false, null, DATA), type: p(false, ['address']) },
  },
  rapporti: {
    path: '/employees', descrizione: 'Rapporti di lavoro (type: staff, agreement, credit, subdivisions, welfare).',
    parametri: {
      companyCode: p(), employeeCode: p(), referenceDate: p(false, null, DATA), changedDate: p(false, null, DATA),
      additionalSubdivisions: p(false, ['true', 'false']), excludeTerminatedToDate: p(false, null, DATA),
      type: p(false, ['staff', 'agreement', 'credit', 'subdivisions', 'welfare']),
    },
  },
  rapporti_storico: {
    path: '/historical-employees', descrizione: 'Storico dei rapporti di lavoro (ultimi 3 anni e 13 mesi futuri).',
    parametri: { companyCode: p(), employeeCode: p(), type: p(false, ['staff', 'agreement']) },
  },
  open_data_store: {
    path: '/hr-open-data-store', descrizione: 'Archivio HR Open Data Store di un\'azienda da una data.',
    parametri: {
      companyCode: p(true), employeeCode: p(), applicationCode: p(), dateFrom: p(true, null, DATA), dateTo: p(false, null, DATA),
      idField: p(), groupingCode: p(),
    },
  },
  organigramma_collaboratore: {
    path: '/organization/employee', descrizione: 'Un collaboratore e i suoi responsabili in organigramma.',
    parametri: {
      modelCompanyCode: p(true), modelCode: p(true), subjectCompanyCode: p(true), subjectCode: p(true),
      maximumHierarchyLevel: p(false, null, 'numero'), referenceDate: p(false, null, DATA),
    },
  },
  organigramma_responsabile: {
    path: '/organization/manager', descrizione: 'Un responsabile e i suoi collaboratori diretti (e indiretti).',
    parametri: {
      modelCompanyCode: p(true), modelCode: p(true), subjectCompanyCode: p(true), subjectCode: p(true),
      indirectEmployees: p(false, ['true', 'false']), referenceDate: p(false, null, DATA), maximumHierarchyLevel: p(false, null, 'numero'),
    },
  },
  organigramma_struttura: {
    path: '/organization/structure/', descrizione: 'Struttura organizzativa: caselle e casella superiore.',
    parametri: { modelCompanyCode: p(true), modelCode: p(true), referenceDate: p(false, null, DATA) },
  },
  timbrature: {
    path: '/stamping', descrizione: 'Timbrature in un periodo.',
    parametri: {
      fromDate: p(true, null, DATA), toDate: p(true, null, DATA), companyCode: p(), employeeCode: p(),
      subjectCompanyCode: p(), subjectCode: p(), systemCode: p(), badgeCode: p(), scopeCode: p(false, ['1', '2', '3', '4', '5']),
    },
  },
  soggetti: {
    path: '/subjects', descrizione: 'Anagrafica soggetti (type: subjectTypes, address, otherAddresses, familyStatus, attendance, document).',
    parametri: {
      companyCode: p(), subjectCode: p(), referenceDate: p(false, null, DATA), changedDate: p(false, null, DATA),
      validityStartDate: p(false, null, DATA),
      type: p(false, ['subjectTypes', 'address', 'otherAddresses', 'familyStatus', 'attendance', 'document']),
    },
  },
  eventi_calendario: {
    path: '/task', descrizione: 'Eventi di calendario in un periodo.',
    parametri: {
      fromDate: p(true, null, DATA), toDate: p(true, null, DATA), companyCode: p(), employeeCode: p(),
      subjectCompanyCode: p(), subjectCode: p(), eventType: p(false, ['05', '07', '20', '30', '40', '99']),
    },
  },
  turni: {
    path: '/shift-planning/', descrizione: 'Pianificazione turni in un periodo.',
    parametri: { companyCode: p(), employeeCode: p(), fromDate: p(true, null, DATA), toDate: p(true, null, DATA) },
  },
  giustificativi: {
    path: '/justification/', descrizione: 'Giustificativi a preventivo in un periodo (GIP, OVP, LOT, ABS).',
    parametri: {
      companyCode: p(), employeeCode: p(), fromDate: p(true, null, DATA), toDate: p(true, null, DATA),
      requestType: p(false, ['GIP', 'OVP', 'LOT', 'ABS']),
    },
  },
  utente: {
    path: '/users', descrizione: 'Informazioni sull\'utente autenticato per un\'azienda.',
    parametri: { companyCode: p(true) },
  },
};
