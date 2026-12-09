export function Pairing({ error }: { error?: string | undefined }) {
  return (
    <main className="grid h-full place-items-center p-6">
      <div className="max-w-md space-y-3 text-center">
        <h1 className="text-lg font-semibold text-fg">Parear este navegador</h1>
        <p className="text-fg-2">
          Abra neste navegador uma URL de pareamento gerada pelo servidor (<code>t3 pair</code>)
          para entrar no Maestro.
        </p>
        {error === undefined ? null : (
          <p role="alert" className="text-del">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
