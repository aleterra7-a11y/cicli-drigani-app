import React from 'react';
import { HistoryLog } from '../lib/types';
import { getCleanActionVerb, getActionVisuals, humanizeDetails } from '../utils/actions';
import { CloseIcon } from './Icons';

interface NotificationPanelProps {
  logs: HistoryLog[];
  onClose: () => void;
  onNotificationClick: (log: HistoryLog) => void;
}

const NotificationPanel: React.FC<NotificationPanelProps> = ({ logs, onClose, onNotificationClick }) => {
  return (
    <div className="absolute top-full max-sm:left-3 max-sm:right-3 sm:right-0 sm:w-96 mt-2 bg-white text-slate-900 rounded-xl shadow-2xl border border-gray-200 z-50 max-h-[72dvh] sm:max-h-[70vh] flex flex-col overflow-hidden">
      <div className="flex justify-between items-center p-3 border-b border-gray-200 shrink-0">
        <h3 className="font-semibold text-gray-800">Notifiche</h3>
        <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer" aria-label="Chiudi notifiche">
            <CloseIcon className="w-5 h-5" />
        </button>
      </div>
      <div className="overflow-y-auto overscroll-contain">
        {logs.length > 0 ? (
          <ul className="divide-y divide-gray-100">
            {logs.slice(0, 20).map(log => { // Show latest 20
              const { icon } = getActionVisuals(log.action);
              const userName = log.userName || (log.user ? log.user.split('@')[0] : 'Un operatore');
              const verb = getCleanActionVerb(log.action, log.itemType as any, userName);
              return (
                <li key={log.id}>
                  <button
                    onClick={() => onNotificationClick(log)}
                    className="w-full text-left flex items-start gap-3 p-3 hover:bg-gray-50 focus:outline-none focus:bg-gray-100 transition-colors"
                  >
                    <div className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 mt-0.5">
                      {icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-700 leading-snug break-words">
                        <span className="font-semibold">{userName}</span> {verb} <span className="font-semibold">{log.itemParty}</span>.
                      </p>
                      {log.details && (
                        <p className="text-xs text-gray-600 mt-0.5 line-clamp-2">
                          {humanizeDetails(log.details)}
                        </p>
                      )}
                      <p className="text-xs text-gray-500 mt-1">
                        {new Date(log.timestamp).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-gray-500 text-sm p-6 text-center">Nessuna notifica recente.</p>
        )}
      </div>
      {logs.length > 20 && (
        <div className="p-2 text-center border-t border-gray-200">
            <p className="text-xs text-gray-500">Mostrando le 20 notifiche più recenti.</p>
        </div>
      )}
    </div>
  );
};

export default NotificationPanel;