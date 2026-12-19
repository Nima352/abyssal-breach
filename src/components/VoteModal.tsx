import React from 'react';
import { CrewStateSnapshot, VoteSession } from '../game/types';

interface VoteModalProps {
  session: VoteSession;
  crew: CrewStateSnapshot[];
  localCrewId: string | null;
  onVote: (targetId: string) => void;
}

export const VoteModal: React.FC<VoteModalProps> = ({
  session,
  crew,
  localCrewId,
  onVote,
}) => {
  const hasVoted = localCrewId ? Boolean(session.votes[localCrewId]) : false;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#02060d]/82"
      role="dialog"
      aria-modal="true"
      aria-label="Emergency Crew Tribunal"
    >
      <div className="w-full max-w-xl bg-[#081220] border-2 border-red-500/80 shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
        <div className="flex items-center justify-between px-6 py-4 bg-[#1c0a0d] border-b border-red-900">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-wider text-red-200">
              Emergency Crew Tribunal
            </h2>
            <p className="text-xs text-red-300/80 font-mono-tabular mt-0.5">
              Called by {session.callerName} · Crisis timers paused
            </p>
          </div>
          <div className="font-mono-tabular font-bold text-2xl text-amber-300">
            {Math.max(0, Math.ceil(session.timeRemaining))}s
          </div>
        </div>

        <div className="p-6 space-y-4">
          {session.resolved ? (
            <div className="p-5 bg-[#0c1a2e] border border-amber-500/60 text-center">
              <p className="font-display text-lg font-bold text-amber-200">{session.resultText}</p>
              <p className="text-xs text-slate-400 font-mono-tabular mt-2">
                Returning crew to emergency stations...
              </p>
            </div>
          ) : (
            <>
              {session.clues && session.clues.length > 0 && (
                <div className="bg-[#050c17] border border-slate-700/80 p-3 space-y-1.5">
                  <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-amber-300">
                    Crew Witness Reports
                  </div>
                  {session.clues.map((clue, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-slate-200">
                      <span
                        className="w-2 h-4 mt-0.5 shrink-0"
                        style={{ backgroundColor: clue.speakerColor }}
                      />
                      <span>
                        <strong className="font-display text-slate-100">{clue.speakerName}:</strong>{' '}
                        &ldquo;{clue.text}&rdquo;
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-sm text-slate-300">
                Select a crew member to lock in the Medbay Brig, or skip the vote.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {crew.map((member) => {
                  const disabled = !member.alive || member.inBrig || hasVoted;
                  const voteCount = Object.values(session.votes).filter((v) => v === member.id).length;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onVote(member.id)}
                      className="flex items-center justify-between p-3 bg-[#0d1c30] hover:bg-[#152a45] disabled:opacity-50 border border-slate-700 text-left cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="w-4 h-7 border border-slate-900 shrink-0"
                          style={{ backgroundColor: member.color.primary }}
                        />
                        <div>
                          <div className="font-display font-bold text-sm text-slate-100">
                            {member.name}
                          </div>
                          <div className="text-[11px] font-mono-tabular text-slate-400">
                            {member.inBrig ? 'IN BRIG' : !member.alive ? 'DOWN' : member.roomId.replace('_', ' ')}
                          </div>
                        </div>
                      </div>
                      {voteCount > 0 && (
                        <span className="font-mono-tabular text-xs font-bold text-amber-300">
                          {voteCount} vote{voteCount > 1 ? 's' : ''}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={hasVoted}
                  onClick={() => onVote('skip')}
                  className="px-5 py-2 bg-[#112238] hover:bg-[#19304d] disabled:opacity-50 border border-slate-600 text-xs font-display font-bold uppercase tracking-wider text-slate-200 cursor-pointer"
                >
                  Skip Vote
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
