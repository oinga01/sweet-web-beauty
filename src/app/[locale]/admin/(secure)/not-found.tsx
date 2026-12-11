import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default function AdminNotFound() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <p className="text-xs font-semibold tracking-[0.3em] text-rose-deep">404</p>
      <h1 className="mt-3 text-4xl text-cocoa">Élément introuvable</h1>
      <p className="mt-3 text-muted-foreground">Ce produit ou cette commande n’existe pas, ou a été supprimé.</p>
      <Link href="/admin" className={buttonVariants({ className: "mt-8" })}>
        Retour au tableau de bord
      </Link>
    </div>
  );
}
