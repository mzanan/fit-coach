"use client";

import { AddCatalogItem } from "@/components/catalog/AddCatalogItem";
import { CatalogList } from "@/components/catalog/CatalogList";
import { CatalogSkeleton } from "@/components/catalog/CatalogSkeleton";
import { useCatalog } from "@/components/catalog/useCatalog";
import { Page } from "@/components/ui/Page";

export function CatalogView() {
  const catalog = useCatalog();

  if (!catalog) return <CatalogSkeleton />;

  return (
    <Page
      title="Catalog"
      fab
      description={
        catalog.length === 1 ? "1 saved meal" : `${catalog.length} saved meals`
      }
      action={
        catalog.length > 0 ? (
          <div className="hidden md:block">
            <AddCatalogItem variant="inline" />
          </div>
        ) : undefined
      }
    >
      <CatalogList items={catalog} />
    </Page>
  );
}
