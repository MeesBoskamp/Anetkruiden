import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ChevronDown, ExternalLink, Eye, Settings2, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { ImageEditor, type ImageItem } from "@/components/admin/ImageEditor";
import { ListEditor } from "@/components/admin/ListEditor";
import { PreviewFrame } from "@/components/admin/PreviewFrame";
import { DEFAULT_BAG_LABELS } from "@/components/site/BagAnimation";
import {
  PRODUCT_SECTIONS,
  ProductPageView,
  type ProductSectionId,
} from "@/components/site/ProductPageView";
import { AdminPage, adminBtn, ErrorNote, Field, inputClass, Loading } from "@/components/admin/ui";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Switch } from "@/components/ui/switch";
import {
  centsToInput,
  deleteProduct,
  errorMessage,
  getAdminProduct,
  listAdminProducts,
  parseEuro,
  saveProduct,
  slugify,
  type ProductInput,
} from "@/lib/admin/api";
import type { Product } from "@/content/products";
import { fromDb, useCatalog, type DbProduct } from "@/lib/catalog";

export const Route = createFileRoute("/beheer/producten/$id")({
  component: ProductEditorPage,
});

type Form = {
  name: string;
  slug: string;
  short_description: string;
  price: string;
  stock: string;
  images: ImageItem[];
  is_visible: boolean;
  is_example: boolean;
  badge: string;
  compare_at: string;
  tagline: string;
  size: string;
  story: string;
  facts: { label: string; value: string }[];
  contents: { amount: string; item: string }[];
  about_title: string;
  about_body: string;
  ingredients: string;
  allergens: string;
  origin: string;
  storage: string;
  packaging: string;
  usage: { title: string; body: string }[];
  tip: string;
  faq: { q: string; a: string }[];
  weight_grams: string;
  seo_title: string;
  seo_description: string;
  animation: "" | "kamille";
  animation_labels: { text: string }[];
  /** false zolang de animatiekolommen nog niet in de database staan. */
  animation_column: boolean;
};

const blank: Form = {
  name: "",
  slug: "",
  short_description: "",
  price: "",
  stock: "0",
  images: [],
  is_visible: true,
  is_example: false,
  badge: "",
  compare_at: "",
  tagline: "",
  size: "",
  story: "",
  facts: [],
  contents: [],
  about_title: "",
  about_body: "",
  ingredients: "",
  allergens: "",
  origin: "",
  storage: "",
  packaging: "",
  usage: [],
  tip: "",
  faq: [],
  weight_grams: "",
  seo_title: "",
  seo_description: "",
  animation: "",
  animation_labels: [],
  animation_column: false,
};

function toForm(p: DbProduct): Form {
  return {
    name: p.name,
    slug: p.slug,
    short_description: p.short_description,
    price: centsToInput(p.price_cents),
    stock: String(p.stock),
    images: (p.images ?? []).map((im) => ({ url: im.url, alt: im.alt ?? "" })),
    is_visible: p.is_visible,
    is_example: p.is_example,
    badge: p.badge ?? "",
    compare_at: centsToInput(p.compare_at_price_cents),
    tagline: p.tagline ?? "",
    size: p.size ?? "",
    story: p.story ?? "",
    facts: p.facts ?? [],
    contents: p.contents ?? [],
    about_title: p.about_title ?? "",
    about_body: p.about_body ?? "",
    ingredients: p.ingredients ?? "",
    allergens: p.allergens ?? "",
    origin: p.origin ?? "",
    storage: p.storage ?? "",
    packaging: p.packaging ?? "",
    usage: p.usage ?? [],
    tip: p.tip ?? "",
    faq: p.faq ?? [],
    weight_grams: p.weight_grams ? String(p.weight_grams) : "",
    seo_title: p.seo_title ?? "",
    seo_description: p.seo_description ?? "",
    animation: p.animation ?? "",
    animation_labels: (p.animation_labels ?? []).map((text) => ({ text })),
    animation_column: "animation" in p,
  };
}

type Errors = Partial<Record<keyof Form, string>>;

const opt = (s: string) => (s.trim() ? s.trim() : null);

function validate(f: Form): { errors: Errors; input?: Omit<ProductInput, "sort_order"> } {
  const errors: Errors = {};
  if (!f.name.trim()) errors.name = "Vul een naam in.";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug))
    errors.slug = "Alleen kleine letters, cijfers en streepjes.";
  if (!f.short_description.trim()) errors.short_description = "Vul een beschrijving in.";
  const price = parseEuro(f.price);
  if (!price || price <= 0) errors.price = "Vul een geldige prijs in, bijv. 14,95.";
  const stock = Number(f.stock);
  if (f.stock.trim() === "" || !Number.isInteger(stock) || stock < 0)
    errors.stock = "Vul een aantal in (0 of meer).";
  const compare = f.compare_at.trim() ? parseEuro(f.compare_at) : null;
  if (f.compare_at.trim() && (!compare || (price && compare <= price)))
    errors.compare_at = "De van-prijs moet hoger zijn dan de prijs.";
  const weight = f.weight_grams.trim() ? Number(f.weight_grams) : null;
  if (weight !== null && (!Number.isInteger(weight) || weight <= 0))
    errors.weight_grams = "Hele grammen.";
  if (Object.keys(errors).length) return { errors };

  const clean = <T extends Record<string, string>>(rows: T[], keys: (keyof T)[]) =>
    rows
      .map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.trim()])) as T)
      .filter((r) => keys.some((k) => r[k]));

  return {
    errors,
    input: {
      name: f.name.trim(),
      slug: f.slug,
      short_description: f.short_description.trim(),
      price_cents: price!,
      stock,
      images: f.images.map((im) => ({ url: im.url, alt: im.alt.trim() || null })),
      is_visible: f.is_visible,
      is_example: f.is_example,
      badge: opt(f.badge),
      compare_at_price_cents: compare,
      tagline: opt(f.tagline),
      size: opt(f.size),
      story: opt(f.story),
      facts: clean(f.facts, ["label", "value"]).filter((r) => r.label && r.value),
      contents: clean(f.contents, ["item"]),
      about_title: opt(f.about_title),
      about_body: opt(f.about_body),
      ingredients: opt(f.ingredients),
      allergens: opt(f.allergens),
      origin: opt(f.origin),
      storage: opt(f.storage),
      packaging: opt(f.packaging),
      usage: clean(f.usage, ["title", "body"]),
      tip: opt(f.tip),
      faq: clean(f.faq, ["q", "a"]).filter((r) => r.q && r.a),
      weight_grams: weight,
      seo_title: opt(f.seo_title),
      seo_description: opt(f.seo_description),
      // Alleen meesturen als de kolommen bestaan (of als er echt een animatie is gekozen).
      ...(f.animation_column || f.animation
        ? {
            animation: f.animation || null,
            animation_labels: f.animation
              ? f.animation_labels.map((l) => l.text.trim()).filter(Boolean)
              : [],
          }
        : {}),
    },
  };
}

/** In welk blok van het bewerkpaneel een veld staat (voor foutmeldingen). */
const FIELD_SECTION: Partial<Record<keyof Form, ProductSectionId | "advanced">> = {
  name: "kop",
  short_description: "kop",
  price: "kop",
  compare_at: "kop",
  stock: "kop",
  slug: "advanced",
  weight_grams: "advanced",
};

/** Het formulier als productregel, zodat het voorbeeld dezelfde opmaak gebruikt als de website. */
function toPreviewRow(f: Form, base: DbProduct | null): DbProduct {
  const stock = Number(f.stock);
  return {
    id: base?.id ?? "nieuw",
    slug: f.slug || "nieuw-product",
    name: f.name.trim() || "Naam van het product",
    short_description: f.short_description,
    price_cents: parseEuro(f.price) ?? 0,
    stock: f.stock.trim() !== "" && Number.isFinite(stock) ? stock : 1,
    images: f.images,
    sort_order: base?.sort_order ?? 0,
    is_visible: f.is_visible,
    is_example: f.is_example,
    badge: opt(f.badge),
    tagline: opt(f.tagline),
    size: opt(f.size),
    compare_at_price_cents: f.compare_at.trim() ? parseEuro(f.compare_at) : null,
    story: f.story,
    facts: f.facts,
    contents: f.contents,
    about_title: opt(f.about_title),
    about_body: opt(f.about_body),
    ingredients: opt(f.ingredients),
    allergens: opt(f.allergens),
    origin: opt(f.origin),
    storage: opt(f.storage),
    packaging: opt(f.packaging),
    usage: f.usage,
    tip: opt(f.tip),
    faq: f.faq,
    weight_grams: null,
    seo_title: null,
    seo_description: null,
    animation: f.animation || null,
    animation_labels: f.animation_labels.map((l) => l.text),
    created_at: base?.created_at ?? "",
    updated_at: base?.updated_at ?? "",
  };
}

/** Of een blok leeg is en dus niet op de website komt. */
function isEmptySection(p: Product, id: ProductSectionId): boolean {
  switch (id) {
    case "kenmerken":
      return p.facts.length === 0;
    case "verhaal":
      return p.story.length === 0;
    case "inhoud":
      return !p.contents || p.contents.length === 0;
    case "achtergrond":
      return !p.about;
    case "details":
      return !p.ingredients && !p.allergens && !p.origin && !p.storage && !p.packaging;
    case "gebruik":
      return p.usage.length === 0 && !p.tip;
    case "faq":
      return p.faq.length === 0;
    default:
      return false;
  }
}

function ProductEditorPage() {
  const { id } = Route.useParams();
  const isNew = id === "nieuw";
  const query = useQuery({
    queryKey: ["admin", "product", id],
    queryFn: () => getAdminProduct(id),
    enabled: !isNew,
  });

  if (!isNew && query.isPending) return <Loading />;
  if (!isNew && query.error) {
    return (
      <AdminPage title="Product">
        <ErrorNote>{errorMessage(query.error)}</ErrorNote>
      </AdminPage>
    );
  }
  return <ProductEditor key={id} product={isNew ? null : (query.data ?? null)} />;
}

function ProductEditor({ product }: { product: DbProduct | null }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [form, setForm] = useState<Form>(() => (product ? toForm(product) : blank));
  const [errors, setErrors] = useState<Errors>({});
  const [slugTouched, setSlugTouched] = useState(!!product);
  const [dirty, setDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Waarschuwen bij weggaan met niet-opgeslagen wijzigingen.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  function set<K extends keyof Form>(key: K, value: Form[K]) {
    setDirty(true);
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === "name" && !slugTouched) next.slug = slugify(String(value));
      return next;
    });
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  }

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["admin"] }),
      qc.invalidateQueries({ queryKey: ["catalog"] }),
    ]);

  const save = useMutation({
    mutationFn: async (input: Omit<ProductInput, "sort_order">) => {
      if (product) return saveProduct(product.id, { ...input, sort_order: product.sort_order });
      // Nieuw product komt onderaan de lijst.
      const all = await listAdminProducts();
      const last = all.reduce((m, p) => Math.max(m, p.sort_order), 0);
      return saveProduct(null, { ...input, sort_order: last + 1 });
    },
    onSuccess: async (newId) => {
      setDirty(false);
      await refresh();
      toast.success(product ? "Product opgeslagen" : "Product toegevoegd");
      if (!product) navigate({ to: "/beheer/producten/$id", params: { id: newId }, replace: true });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: () => deleteProduct(product!.id),
    onSuccess: async () => {
      setDirty(false);
      await refresh();
      toast.success("Product verwijderd");
      navigate({ to: "/beheer/producten" });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const { errors, input } = validate(form);
    setErrors(errors);
    if (!input) {
      toast.error("Nog niet alle verplichte velden zijn goed ingevuld.");
      const first = Object.keys(errors)[0] as keyof Form;
      const section = FIELD_SECTION[first];
      setView("edit");
      if (section === "advanced") setAdvancedOpen(true);
      else if (section) setActive(section);
      window.setTimeout(
        () =>
          document
            .getElementById(`f-${first}`)
            ?.scrollIntoView({ behavior: "smooth", block: "center" }),
        100,
      );
      return;
    }
    save.mutate(input);
  }

  const txt = (
    key: keyof Form,
    props: {
      placeholder?: string;
      rows?: number;
      type?: string;
      inputMode?: "decimal" | "numeric";
    } = {},
  ) =>
    props.rows ? (
      <textarea
        id={`f-${key}`}
        rows={props.rows}
        value={form[key] as string}
        placeholder={props.placeholder}
        onChange={(e) => set(key, e.target.value as never)}
        aria-invalid={!!errors[key]}
        className={inputClass}
      />
    ) : (
      <input
        id={`f-${key}`}
        type={props.type ?? "text"}
        inputMode={props.inputMode}
        value={form[key] as string}
        placeholder={props.placeholder}
        onChange={(e) => set(key, e.target.value as never)}
        aria-invalid={!!errors[key]}
        className={inputClass}
      />
    );

  const catalog = useCatalog();
  const previewIndex = Math.max(
    0,
    catalog.findIndex((p) => p.slug === product?.slug),
  );
  const preview = useMemo(
    () => fromDb(toPreviewRow(form, product), previewIndex),
    [form, product, previewIndex],
  );
  const others = catalog.filter((p) => p.slug !== (product?.slug ?? form.slug));

  const [active, setActive] = useState<ProductSectionId | "">("kop");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [view, setView] = useState<"edit" | "preview">("edit");
  const previewRef = useRef<HTMLDivElement>(null);

  function scrollPreviewTo(id: ProductSectionId) {
    const box = previewRef.current;
    const el = box?.querySelector(`[data-section="${id}"]`);
    if (!box || !el) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: Math.max(0, top - 40), behavior: "smooth" });
  }

  /** Klik op een blok in het voorbeeld: open de bijbehorende velden. */
  function selectFromPreview(id: ProductSectionId) {
    setActive(id);
    setView("edit");
    // Na het openklappen naar de velden scrollen.
    window.setTimeout(
      () =>
        document
          .getElementById(`sec-${id}`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      50,
    );
  }

  /** Blok openklappen in het paneel: het voorbeeld scrolt mee. */
  function openSection(value: string) {
    setActive(value as ProductSectionId | "");
    if (value) window.setTimeout(() => scrollPreviewTo(value as ProductSectionId), 50);
  }

  const sectionErrors = (id: ProductSectionId | "advanced") =>
    (Object.keys(errors) as (keyof Form)[]).some((k) => errors[k] && FIELD_SECTION[k] === id);

  return (
    <form onSubmit={submit} noValidate>
      <div className="mx-auto max-w-[1800px] px-4 py-6 sm:px-6">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/beheer/producten"
              className={adminBtn.ghost}
              aria-label="Terug naar producten"
            >
              <ArrowLeft className="size-4" /> Producten
            </Link>
            <h1 className="truncate text-3xl sm:text-4xl">
              {product ? form.name || product.name : "Nieuw product"}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {product?.is_visible && (
              <a
                href={`/producten/${product.slug}`}
                target="_blank"
                rel="noreferrer"
                className={adminBtn.secondary}
              >
                <ExternalLink className="size-4" /> Bekijk op de website
              </a>
            )}
          </div>
        </header>

        {/* Op telefoon: wisselen tussen bewerken en voorbeeld. */}
        <div className="mb-4 grid grid-cols-2 border border-ink lg:hidden" role="tablist">
          {(
            [
              ["edit", "Bewerken"],
              ["preview", "Voorbeeld"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={`py-2 text-sm font-semibold ${view === v ? "bg-ink text-white" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(400px,1fr)]">
          {/* Voorbeeld van de productpagina */}
          <div
            className={`min-w-0 lg:sticky lg:top-20 ${view === "preview" ? "" : "hidden lg:block"}`}
          >
            <p className="mb-2 text-sm text-muted-foreground">
              <Eye className="mr-1 inline size-4 align-[-3px]" />
              Zo ziet de productpagina eruit. Klik op een blok om het te bewerken; lege blokken
              (stippellijn) staan niet op de website.
            </p>
            <div
              ref={previewRef}
              className="border border-border bg-paper lg:h-[calc(100dvh-11rem)] lg:overflow-y-auto"
            >
              <PreviewFrame>
                <ProductPageView
                  product={preview}
                  others={others}
                  edit={{ active: active || null, onSelect: selectFromPreview }}
                />
              </PreviewFrame>
            </div>
          </div>

          {/* Bewerkpaneel */}
          <div className={`min-w-0 space-y-4 pb-8 ${view === "edit" ? "" : "hidden lg:block"}`}>
            <Toggle
              label="Zichtbaar op de website"
              hint="Uit = verborgen voor bezoekers, maar bewaard in het beheer."
              checked={form.is_visible}
              onChange={(v) => set("is_visible", v)}
            />

            <Accordion
              type="single"
              collapsible
              value={active}
              onValueChange={openSection}
              className="border border-border bg-card"
            >
              {PRODUCT_SECTIONS.map((s, i) => {
                const empty = isEmptySection(preview, s.id);
                const hasError = sectionErrors(s.id);
                return (
                  <AccordionItem
                    key={s.id}
                    value={s.id}
                    id={`sec-${s.id}`}
                    className="scroll-mt-24 border-border last:border-b-0"
                  >
                    <AccordionTrigger className="px-5 text-base font-semibold hover:no-underline data-[state=open]:bg-cream/60">
                      <span className="flex flex-1 items-center gap-3">
                        <span className="w-5 text-sm text-muted-foreground">{i + 1}</span>
                        <span>{s.label}</span>
                        {hasError && (
                          <span className="text-xs font-semibold text-destructive">controleer</span>
                        )}
                        {empty && !hasError && (
                          <span className="ml-auto mr-2 text-xs font-normal text-muted-foreground">
                            leeg
                          </span>
                        )}
                      </span>
                    </AccordionTrigger>
                    <AccordionContent className="space-y-5 px-5 pt-4">
                      {renderSection(s.id)}
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>

            <Collapsible
              open={advancedOpen}
              onOpenChange={setAdvancedOpen}
              className="border border-border bg-card"
            >
              <CollapsibleTrigger className="flex w-full items-center justify-between px-5 py-4 text-left">
                <span>
                  <span className="flex items-center gap-2 text-base font-semibold">
                    <Settings2 className="size-4" /> Geavanceerd
                    {sectionErrors("advanced") && (
                      <span className="text-xs font-semibold text-destructive">controleer</span>
                    )}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Webadres, verzendgewicht, Google en verwijderen. Niet zichtbaar op de pagina.
                  </span>
                </span>
                <ChevronDown
                  className={`size-4 shrink-0 transition-transform ${advancedOpen ? "rotate-180" : ""}`}
                />
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-5 border-t border-border px-5 py-5">
                <Field
                  label="Adres op de website"
                  htmlFor="f-slug"
                  required
                  error={errors.slug}
                  hint={`anetkruiden.nl/producten/${form.slug || "…"}${product ? ". Let op: oude links werken niet meer als je dit wijzigt." : ""}`}
                >
                  <input
                    id="f-slug"
                    value={form.slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      set("slug", slugify(e.target.value));
                    }}
                    className={inputClass}
                  />
                </Field>
                <Field
                  label="Verzendgewicht (gram)"
                  htmlFor="f-weight_grams"
                  error={errors.weight_grams}
                  hint="Inclusief verpakking; handig voor de verzendkosten."
                >
                  {txt("weight_grams", { type: "number", inputMode: "numeric" })}
                </Field>
                <div className="space-y-4 border-t border-border pt-5">
                  <div>
                    <p className="text-sm font-semibold">
                      Zo kan het product in Google verschijnen
                    </p>
                    <div className="mt-2 border border-border bg-white p-4">
                      <p className="truncate text-xs text-muted-foreground">
                        anetkruiden.nl › producten › {form.slug || "…"}
                      </p>
                      <p className="truncate text-lg text-[#1a0dab]">
                        {form.seo_title.trim() || `${form.name || "Naam"} | ANET`}
                      </p>
                      <p className="line-clamp-2 text-sm text-muted-foreground">
                        {form.seo_description.trim() ||
                          form.short_description.trim() ||
                          "De beschrijving van het product."}
                      </p>
                    </div>
                  </div>
                  <Field
                    label="Titel in Google"
                    htmlFor="f-seo_title"
                    hint={`Leeg = “${form.name || "Naam"} | ANET”`}
                  >
                    {txt("seo_title")}
                  </Field>
                  <Field
                    label="Omschrijving in Google"
                    htmlFor="f-seo_description"
                    hint="Leeg = de beschrijving bovenaan de pagina."
                  >
                    {txt("seo_description", { rows: 2 })}
                  </Field>
                </div>
                {product && (
                  <div className="border-t border-border pt-5">
                    <p className="text-sm font-semibold">Product verwijderen</p>
                    <p className="mb-3 text-xs text-muted-foreground">
                      Liever tijdelijk weg? Zet het product dan op verborgen. Oude bestellingen
                      blijven bewaard.
                    </p>
                    <button
                      type="button"
                      className={adminBtn.danger}
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 className="size-4" /> Verwijderen
                    </button>
                  </div>
                )}
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 z-20 border-t border-border bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1800px] items-center justify-end gap-3 px-4 py-3 sm:px-6">
          <span className="mr-auto text-sm text-muted-foreground">
            {dirty ? (
              "Niet-opgeslagen wijzigingen"
            ) : (
              <span className="hidden sm:inline">
                Velden met * zijn verplicht. Wat je leeg laat, staat niet op de website.
              </span>
            )}
          </span>
          <Link to="/beheer/producten" className={adminBtn.secondary}>
            Annuleren
          </Link>
          <button type="submit" className={adminBtn.primary} disabled={save.isPending}>
            {save.isPending ? "Opslaan…" : product ? "Opslaan" : "Product toevoegen"}
          </button>
        </div>
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent className="rounded-none">
          <AlertDialogTitle>{product?.name} verwijderen?</AlertDialogTitle>
          <AlertDialogDescription>
            Het product verdwijnt van de website en uit het beheer. Dit kan niet ongedaan worden
            gemaakt.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-none">Terug</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-none bg-destructive hover:bg-destructive/90"
              onClick={() => remove.mutate()}
            >
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );

  function renderSection(id: ProductSectionId): ReactNode {
    switch (id) {
      case "media":
        return (
          <>
            <Field
              label="Foto's"
              hint="De eerste foto is de hoofdfoto, ook in de shop. Zonder foto toont de shop een tijdelijke illustratie."
            >
              <ImageEditor value={form.images} onChange={(v) => set("images", v)} />
            </Field>
            <Field
              label="Animatie bovenaan"
              htmlFor="f-animation"
              hint="Een draaiende kraftzak met venster en de knop “Ingrediënten”. De foto's komen dan onder de animatie."
            >
              <select
                id="f-animation"
                value={form.animation}
                onChange={(e) => {
                  const v = e.target.value as Form["animation"];
                  set("animation", v);
                  if (v && form.animation_labels.length === 0)
                    set(
                      "animation_labels",
                      DEFAULT_BAG_LABELS[v].map((text) => ({ text })),
                    );
                }}
                className={inputClass}
              >
                <option value="">Geen animatie (alleen foto's)</option>
                <option value="kamille">Kraftzak met kamille</option>
              </select>
            </Field>
            {form.animation && (
              <div>
                <p className="mb-2 text-xs text-muted-foreground">
                  Teksten naast de zak na een klik op “Ingrediënten”. De eerste helft staat links,
                  de rest rechts. Zet **sterretjes** om een woord voor vetgedrukt. Maximaal 6.
                </p>
                <ListEditor
                  value={form.animation_labels}
                  onChange={(v) => set("animation_labels", v)}
                  columns={[{ key: "text", label: "Tekst", placeholder: "Hele bloemhoofdjes" }]}
                  empty={{ text: "" }}
                  addLabel="Tekst toevoegen"
                  max={6}
                />
              </div>
            )}
          </>
        );
      case "kop":
        return (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Naam"
              htmlFor="f-name"
              required
              error={errors.name}
              hint="De grote titel."
              className="sm:col-span-2"
            >
              {txt("name", { placeholder: "Bijv. Calendulazalf" })}
            </Field>
            <Field
              label="Ondertitel"
              htmlFor="f-tagline"
              hint="Eén regel onder de naam."
              className="sm:col-span-2"
            >
              {txt("tagline")}
            </Field>
            <Field
              label="Beschrijving"
              htmlFor="f-short_description"
              required
              error={errors.short_description}
              hint="Korte tekst onder de naam, ook in de shop en in Google (2 à 3 zinnen)."
              className="sm:col-span-2"
            >
              {txt("short_description", { rows: 3 })}
            </Field>
            <Field label="Prijs (€)" htmlFor="f-price" required error={errors.price}>
              {txt("price", { placeholder: "14,95", inputMode: "decimal" })}
            </Field>
            <Field
              label="Van-prijs (€)"
              htmlFor="f-compare_at"
              error={errors.compare_at}
              hint="Doorgestreept vóór de prijs, voor een aanbieding."
            >
              {txt("compare_at", { inputMode: "decimal" })}
            </Field>
            <Field
              label="Inhoud of formaat"
              htmlFor="f-size"
              hint="Naast de prijs, bijv. 10 g of 100 ml."
            >
              {txt("size")}
            </Field>
            <Field
              label="Voorraad"
              htmlFor="f-stock"
              required
              error={errors.stock}
              hint="0 = label “Uitverkocht”"
            >
              {txt("stock", { type: "number", inputMode: "numeric" })}
            </Field>
            <Field
              label="Eigen label"
              htmlFor="f-badge"
              hint="Gekleurd blokje boven de naam, bijv. Nieuw."
            >
              {txt("badge")}
            </Field>
            <div className="sm:col-span-2">
              <Toggle
                label="Label “Voorbeeldproduct”"
                hint="Voor producten met tijdelijke teksten of prijzen."
                checked={form.is_example}
                onChange={(v) => set("is_example", v)}
              />
            </div>
          </div>
        );
      case "kenmerken":
        return (
          <>
            <p className="text-xs text-muted-foreground">
              Blokjes in een balk onder de foto's, bijv. Inhoud: 6 onderdelen. Maximaal 4.
            </p>
            <ListEditor
              value={form.facts}
              onChange={(v) => set("facts", v)}
              columns={[
                { key: "label", label: "Kenmerk", placeholder: "Herkomst", span: 2 },
                { key: "value", label: "Waarde", placeholder: "Naardermeer", span: 4 },
              ]}
              empty={{ label: "", value: "" }}
              addLabel="Kenmerk toevoegen"
              max={4}
            />
          </>
        );
      case "verhaal":
        return (
          <Field label="Tekst" htmlFor="f-story" hint="Laat een lege regel tussen alinea's.">
            {txt("story", { rows: 7 })}
          </Field>
        );
      case "inhoud":
        return (
          <>
            <p className="text-xs text-muted-foreground">Wat er precies in zit, met hoeveelheid.</p>
            <ListEditor
              value={form.contents}
              onChange={(v) => set("contents", v)}
              columns={[
                { key: "amount", label: "Hoeveelheid", placeholder: "100 ml", span: 2 },
                { key: "item", label: "Onderdeel", placeholder: "amandelolie", span: 4 },
              ]}
              empty={{ amount: "", item: "" }}
              addLabel="Onderdeel toevoegen"
            />
          </>
        );
      case "achtergrond":
        return (
          <>
            <Field label="Titel" htmlFor="f-about_title" hint={`Leeg = “Over ${form.name || "…"}”`}>
              {txt("about_title", { placeholder: "Bijv. Over calendula" })}
            </Field>
            <Field
              label="Tekst"
              htmlFor="f-about_body"
              hint="Zonder tekst wordt het blok niet getoond. Let op: geen medische claims."
            >
              {txt("about_body", { rows: 5 })}
            </Field>
          </>
        );
      case "details":
        return (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Ingrediënten" htmlFor="f-ingredients">
              {txt("ingredients", { rows: 3 })}
            </Field>
            <Field label="Allergenen" htmlFor="f-allergens">
              {txt("allergens", { rows: 3 })}
            </Field>
            <Field label="Herkomst" htmlFor="f-origin">
              {txt("origin", { rows: 2 })}
            </Field>
            <Field label="Bewaren" htmlFor="f-storage">
              {txt("storage", { rows: 2 })}
            </Field>
            <Field
              label="Verpakking"
              htmlFor="f-packaging"
              hint="Bijv. papieren zakje of glazen potje."
              className="sm:col-span-2"
            >
              {txt("packaging")}
            </Field>
          </div>
        );
      case "gebruik":
        return (
          <>
            <p className="text-xs text-muted-foreground">
              Elke gebruikstip is een wit blok; de tip komt als zwart blok erachter.
            </p>
            <ListEditor
              value={form.usage}
              onChange={(v) => set("usage", v)}
              columns={[
                { key: "title", label: "Titel", placeholder: "In de saus" },
                { key: "body", label: "Uitleg", multiline: true },
              ]}
              empty={{ title: "", body: "" }}
              addLabel="Gebruikstip toevoegen"
            />
            <Field label="Tip (zwart blok)" htmlFor="f-tip">
              {txt("tip", { rows: 2 })}
            </Field>
          </>
        );
      case "faq":
        return (
          <ListEditor
            value={form.faq}
            onChange={(v) => set("faq", v)}
            columns={[
              { key: "q", label: "Vraag" },
              { key: "a", label: "Antwoord", multiline: true },
            ]}
            empty={{ q: "", a: "" }}
            addLabel="Vraag toevoegen"
          />
        );
    }
  }
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-4 border border-border p-4">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
