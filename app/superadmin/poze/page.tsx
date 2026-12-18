import PhotoOptimizer from './photo-optimizer'

export default function SuperAdminPhotosPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-1 text-2xl font-semibold">Poze</h1>
      <p className="mb-6 text-sm text-gray-500">Spațiul ocupat de pozele afacerilor. Pozele noi se comprimă automat la încărcare; aici le comprimi pe cele urcate înainte.</p>
      <PhotoOptimizer />
    </div>
  )
}
