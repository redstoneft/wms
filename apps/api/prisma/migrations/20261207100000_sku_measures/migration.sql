-- Product and packaging measurements: master case weight, the product itself, cases per layer and layers per pallet.
ALTER TABLE skus
  ADD COLUMN case_weight_kg decimal(10,3),
  ADD COLUMN product_depth_cm decimal(8,2),
  ADD COLUMN product_width_cm decimal(8,2),
  ADD COLUMN product_height_cm decimal(8,2),
  ADD COLUMN cases_per_layer integer CHECK (cases_per_layer IS NULL OR cases_per_layer > 0),
  ADD COLUMN layers_per_pallet integer CHECK (layers_per_pallet IS NULL OR layers_per_pallet > 0);
