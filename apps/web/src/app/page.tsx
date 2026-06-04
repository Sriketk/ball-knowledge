import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 p-8">
      <h1 className="text-5xl font-black tracking-tight">ball-knowledge</h1>
      <p className="text-neutral-400 max-w-md text-center">
        Get matched 1v1. Take turns naming NBA players. No repeats. 15s per turn. Loser disconnects.
      </p>
      <Link
        href="/play"
        className="rounded-full bg-orange-500 px-8 py-3 text-lg font-bold text-black hover:bg-orange-400"
      >
        Play
      </Link>
    </main>
  );
}
