-- AlterEnum
ALTER TYPE "SaleSource" ADD VALUE 'SIMULATED';

-- CreateTable
CREATE TABLE "ml_simulated_orders" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "order" JSONB NOT NULL,
    "payments" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ml_simulated_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ml_simulated_orders_accountId_idx" ON "ml_simulated_orders"("accountId");

-- AddForeignKey
ALTER TABLE "ml_simulated_orders" ADD CONSTRAINT "ml_simulated_orders_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "mercadolibre_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
