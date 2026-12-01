
import React from 'react';
import { ActionType, LogItemType } from '../lib/types';
import { PlusIcon, CheckCircleIcon, PencilIcon, TrashIcon, WrenchIcon, BoxIcon } from '../components/Icons';

/**
 * Returns a verb describing the action for use in sentences.
 */
export const getActionVerb = (action: ActionType, itemType?: LogItemType): string => {
    const isAssembly = itemType === 'ASSEMBLY';
    const isInventory = itemType === 'INVENTORY';

    switch(action) {
        case ActionType.CREATED: 
        case ActionType.ASSEMBLY_CREATED:
            return isAssembly ? 'ha creato il montaggio per' : 'ha registrato l\'attività per';
        case ActionType.STATUS_UPDATED: 
            return isAssembly ? 'ha aggiornato lo stato del montaggio di' : 'ha aggiornato lo stato di';
        case ActionType.PHOTOS_EDITED: 
        case ActionType.ASSEMBLY_UPDATED:
            return isAssembly ? 'ha modificato i dati del montaggio di' : 'ha modificato i dati di';
        case ActionType.PHOTO_NOTES_UPDATED: 
            return 'ha aggiornato le note foto di';
        case ActionType.ITEM_DELETED: 
        case ActionType.ASSEMBLY_DELETED:
            return isAssembly ? 'ha ELIMINATO il montaggio di' : 'ha ELIMINATO la registrazione di';
        case ActionType.INVENTORY_UPDATED:
            return 'ha aggiornato la giacenza di';
        case ActionType.QUOTE_CREATED:
            return 'ha creato un preventivo per';
        case ActionType.QUOTE_UPDATED:
            return 'ha modificato il preventivo di';
        case ActionType.QUOTE_DELETED:
            return 'ha ELIMINATO il preventivo di';
        case ActionType.QUOTE_CONVERTED:
            return 'ha trasformato in uscita il preventivo di';
        default: return 'ha eseguito un\'azione su';
    }
};

/**
 * Ritorna il verbo normalizzato per la notifica, prevenendo duplicazioni del verbo ausiliare 'ha'
 * (es. se il nome utente è o termina con 'ha' o se nella frase si creerebbe 'Ha Ha' / 'ha ha').
 */
export const getCleanActionVerb = (action: ActionType, itemType?: LogItemType, userNamePrefix?: string): string => {
    let verb = getActionVerb(action, itemType);
    if (userNamePrefix) {
        const cleanName = userNamePrefix.trim().toLowerCase();
        if (cleanName === 'ha' || cleanName.endsWith(' ha')) {
            verb = verb.replace(/^[Hh]a\s+/, '');
        }
    }
    // Rimuove duplicazioni come "ha ha", "Ha Ha", "ha Ha"
    verb = verb.replace(/\b([Hh]a)\s+([Hh]a)\b/gi, '$1');
    return verb;
};

/**
 * Returns a display-friendly text for an action.
 */
export const getActionText = (action: ActionType): string => {
    switch (action) {
        case ActionType.CREATED: return 'Creazione Spedizione';
        case ActionType.STATUS_UPDATED: return 'Stato Aggiornato';
        case ActionType.PHOTOS_EDITED: return 'Modifica Dati';
        case ActionType.PHOTO_NOTES_UPDATED: return 'Nota Foto';
        case ActionType.ITEM_DELETED: return 'Eliminazione';
        case ActionType.INVENTORY_UPDATED: return 'Aggiornamento Inventario';
        case ActionType.ASSEMBLY_CREATED: return 'Nuovo Montaggio';
        case ActionType.ASSEMBLY_UPDATED: return 'Montaggio Modificato';
        case ActionType.ASSEMBLY_DELETED: return 'Montaggio Eliminato';
        case ActionType.QUOTE_CREATED: return 'Nuovo Preventivo';
        case ActionType.QUOTE_UPDATED: return 'Preventivo Modificato';
        case ActionType.QUOTE_DELETED: return 'Preventivo Eliminato';
        case ActionType.QUOTE_CONVERTED: return 'Preventivo in Uscita';
        default: return 'Azione';
    }
};

/**
 * Returns display text, an icon component, and a background color for an action.
 */
export const getActionVisuals = (action: ActionType) => {
    switch (action) {
        case ActionType.CREATED:
        case ActionType.ASSEMBLY_CREATED:
        case ActionType.QUOTE_CREATED:
        case ActionType.QUOTE_CONVERTED:
            return { text: 'Creazione', icon: React.createElement(PlusIcon, { className: "w-5 h-5" }), color: 'bg-slate-50' };
        case ActionType.STATUS_UPDATED:
            return { text: 'Stato', icon: React.createElement(CheckCircleIcon, { className: "w-5 h-5" }), color: 'bg-slate-50' };
        case ActionType.PHOTOS_EDITED:
        case ActionType.ASSEMBLY_UPDATED:
        case ActionType.PHOTO_NOTES_UPDATED:
        case ActionType.INVENTORY_UPDATED:
        case ActionType.QUOTE_UPDATED:
            return { text: 'Modifica', icon: React.createElement(PencilIcon, { className: "w-5 h-5" }), color: 'bg-slate-50' };
        case ActionType.ITEM_DELETED:
        case ActionType.ASSEMBLY_DELETED:
        case ActionType.QUOTE_DELETED:
            return { text: 'Eliminazione', icon: React.createElement(TrashIcon, { className: "w-5 h-5" }), color: 'bg-red-50' };
        default:
            return { text: 'Azione', icon: React.createElement(BoxIcon, { className: "w-5 h-5" }), color: 'bg-slate-50' };
    }
};

export const STATUS_LABELS: Record<string, string> = {
  PENDING_LOAD: 'In attesa di carico',
  WAREHOUSED: 'Caricato a magazzino',
  IN_PREPARATION: 'In preparazione',
  PENDING_PICKUP: 'Pronto per il ritiro',
  PICKED_UP: 'Ritirato dal corriere',
};

export const humanizeDetails = (text = '') =>
  text.replace(/\b(PENDING_LOAD|WAREHOUSED|IN_PREPARATION|PENDING_PICKUP|PICKED_UP)\b/g, (m) => STATUS_LABELS[m] || m);

