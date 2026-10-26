
import React, { useState } from 'react';
import Modal from './Modal';

const Footer: React.FC = () => {
  const [showPrivacy, setShowPrivacy] = useState(false);

  return (
    <>
      <footer className="mt-auto py-6 bg-white border-t border-slate-200 print:hidden w-full">
        <div className="max-w-5xl mx-auto px-4 flex flex-col sm:flex-row justify-between items-center gap-3 text-sm text-slate-500">
          <p>&copy; {new Date().getFullYear()} Cicli Drigani. Tutti i diritti riservati.</p>
          <button 
            onClick={() => setShowPrivacy(true)}
            className="text-slate-600 hover:text-slate-900 hover:underline focus:outline-none transition-colors font-medium"
          >
            Norme sulla Privacy
          </button>
        </div>
      </footer>

      {showPrivacy && (
        <Modal title="Norme sulla Privacy" onClose={() => setShowPrivacy(false)}>
          <div className="p-6 space-y-4 text-slate-700 text-sm leading-relaxed">
            <h3 className="font-bold text-lg text-slate-900 mb-2">Informativa sulla Privacy dell'Applicazione</h3>
            
            <section>
                <h4 className="font-semibold text-slate-900">1. Titolare del Trattamento</h4>
                <p>
                L'applicazione "Cicli Drigani Store Manager" è uno strumento di gestione aziendale ad uso interno. 
                Il titolare del trattamento dei dati è <strong>Cicli Drigani</strong>.
                </p>
            </section>

            <section>
                <h4 className="font-semibold text-slate-900">2. Dati Raccolti</h4>
                <p>L'applicazione raccoglie e processa le seguenti categorie di dati:</p>
                <ul className="list-disc pl-5 mt-1 space-y-1">
                    <li><strong>Dati Operativi:</strong> Informazioni su merce, inventario, spedizioni e documenti di trasporto.</li>
                    <li><strong>Contenuti Multimediali:</strong> Foto e documenti scansionati caricati dagli operatori.</li>
                    <li><strong>Dati di Accesso:</strong> Email e identificativi degli operatori autorizzati per la gestione della sicurezza e dei log di attività.</li>
                    <li><strong>Dati Dispositivo:</strong> Permessi tecnici (es. fotocamera, notifiche) necessari per le funzionalità dell'app.</li>
                </ul>
            </section>

            <section>
                <h4 className="font-semibold text-slate-900">3. Finalità del Trattamento</h4>
                <p>I dati sono utilizzati esclusivamente per:</p>
                <ul className="list-disc pl-5 mt-1 space-y-1">
                    <li>Gestione logistica del magazzino.</li>
                    <li>Tracciabilità delle operazioni di entrata e uscita merci.</li>
                    <li>Archiviazione digitale e consultazione rapida dello storico.</li>
                </ul>
            </section>

            <section>
                <h4 className="font-semibold text-slate-900">4. Sicurezza e Infrastruttura</h4>
                <p>
                L'applicazione si appoggia all'infrastruttura <strong>Google Cloud Platform (Firebase)</strong>. 
                Tutti i dati sono trasmessi tramite protocolli sicuri (HTTPS) e archiviati in database protetti da regole di sicurezza rigorose, accessibili solo agli utenti autenticati e autorizzati dall'organizzazione.
                </p>
            </section>

            <div className="pt-6 text-center border-t border-slate-100 mt-6">
                <button 
                    onClick={() => setShowPrivacy(false)}
                    className="px-6 py-2.5 bg-slate-800 text-white rounded-lg text-sm font-medium hover:bg-slate-700 transition-colors focus:ring-2 focus:ring-offset-2 focus:ring-slate-800"
                >
                    Chiudi
                </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

export default Footer;
