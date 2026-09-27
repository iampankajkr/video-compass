import type { VideoDigest } from '../../domain/digest';

export function OverviewView({ digest }: { digest: VideoDigest }) {
  return (
    <div className="result-view">
      <section className="content-card">
        <p className="eyebrow">In a nutshell</p>
        <p className="summary-copy">{digest.summary}</p>
      </section>
      <section className="content-card">
        <h3>Key ideas</h3>
        <ul>
          {digest.keyIdeas.map((idea) => (
            <li key={idea}>{idea}</li>
          ))}
        </ul>
      </section>
      <section className="content-card split-card">
        <div>
          <h3>Best for</h3>
          <p>{digest.intendedAudience}</p>
        </div>
        <div>
          <h3>You&apos;ll learn</h3>
          <ul>
            {digest.learningOutcomes.map((outcome) => (
              <li key={outcome}>{outcome}</li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
