export function TechnicalSection() {
  return (
    <section id="setup" className="mx-auto grid max-w-6xl items-center gap-8 px-6 py-16 md:grid-cols-2 md:gap-16 md:py-24">
      <div>
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Run Horolog on your own server</h2>
        <p className="mt-5 leading-relaxed text-fg-muted">
          Horolog is open source under the AGPL-3.0 license and includes no telemetry.
          Use Ollama to process requests locally, or connect OpenAI or Anthropic with your own API key.
        </p>
        <p className="mt-4 leading-relaxed text-fg-muted">
          The model turns your request into structured data. A separate Python scheduler checks your calendar for conflicts, recurring commitments and meeting breaks.
        </p>
      </div>
      <div className="min-w-0">
        <h3 className="text-section">Local model configuration</h3>
        <pre tabIndex={0} role="region" aria-label="Local model example" className="mt-4 overflow-x-auto rounded-card bg-[#24203c] p-5 font-mono text-sm leading-7 text-[#bcf2de]">
          <code>{`HOROLOG_LLM_PROVIDER=ollama
HOROLOG_LLM_MODEL=llama3:8b
HOROLOG_LLM_BASE_URL=http://localhost:11434`}</code>
        </pre>
      </div>
    </section>
  )
}
