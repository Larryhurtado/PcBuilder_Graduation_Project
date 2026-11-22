-- Corrección de datos: dos CPU de la carga inicial estaban marcadas con gráficos integrados y no
-- los tienen. El Ryzen 5 5600 (sin la "G") y el Core i5-12400F (la "F" significa sin gráficos
-- integrados) no traen iGPU. El Ryzen 5 7600 y el Ryzen 7 7800X3D sí la traen (Radeon Graphics
-- de 2 unidades de cómputo), así que no se tocan.
-- Cada corrección publica una versión nueva del componente, como exige la Base de Datos Maestra.
UPDATE catalog.cpu_specs s
   SET has_integrated_graphics = false
  FROM catalog.components c
 WHERE c.id = s.component_id
   AND c.opendb_id IN ('04984638-674b-4384-8866-a7b20d55f8b4',   -- AMD Ryzen 5 5600
                       '19fbd8f2-a226-4b83-9e5d-683db638d337')   -- Intel Core i5 12400F
   AND s.has_integrated_graphics IS DISTINCT FROM false;

SELECT catalog.publish_version(c.id, 'Corrección: la CPU no tiene gráficos integrados', NULL)
  FROM catalog.components c
  JOIN catalog.cpu_specs s ON s.component_id = c.id
 WHERE c.opendb_id IN ('04984638-674b-4384-8866-a7b20d55f8b4', '19fbd8f2-a226-4b83-9e5d-683db638d337')
   AND s.has_integrated_graphics = false
   AND NOT EXISTS (SELECT 1 FROM catalog.component_versions v
                    WHERE v.component_id = c.id
                      AND v.change_reason = 'Corrección: la CPU no tiene gráficos integrados');
