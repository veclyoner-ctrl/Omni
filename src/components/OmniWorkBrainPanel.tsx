import { OMNI_WORK_FEATURES, buildOmniWorkPrompt } from '../utils/omniWorkBrain';

interface OmniWorkBrainPanelProps {
  onAskOmni: (prompt: string) => void;
}

/** Omni Brain — 8 international work features. Har kaam okay. */
export default function OmniWorkBrainPanel({ onAskOmni }: OmniWorkBrainPanelProps) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <h3 className="text-base font-semibold">🧠 Omni Brain — 8 International Work Features</h3>
      <p className="mt-1 text-sm opacity-70">
        Documents, business email, calendar &amp; meetings, website, research, voice, team, and
        analyze — har kaam okay, in your language.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {OMNI_WORK_FEATURES.map((feature) => (
          <button
            key={feature.id}
            type="button"
            onClick={() => onAskOmni(buildOmniWorkPrompt(feature, ''))}
            className="rounded-xl border border-white/10 bg-black/20 p-3 text-left transition hover:border-white/30 hover:bg-white/10"
          >
            <span className="text-2xl">{feature.icon}</span>
            <span className="mt-2 block text-sm font-semibold">{feature.title}</span>
            <span className="mt-1 block text-xs opacity-70">{feature.description}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
