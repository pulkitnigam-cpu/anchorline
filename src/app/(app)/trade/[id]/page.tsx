import { TradePage } from "@/components/TradePage";
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return { title: `Trade ${id}` }; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <TradePage id={Number(id)} />; }
