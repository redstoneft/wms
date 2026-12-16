# Manual de operación (personal de piso)

Todas las pantallas de piso están en **Modo Almacén** (botón en la parte superior o menú `Almacén`). Reglas generales:

* El cuadro de escaneo siempre está activo: escanee y listo (no toque la pantalla para escribir).
* **Verde + bip corto = correcto.** **Rojo + bip largo = error**: lea el mensaje, pulse **OK** y corrija. El sistema nunca deja pasar un error "a la fuerza": si algo no cuadra, avise al supervisor.
* Nunca marque nada como terminado a mano: el sistema lo hace cuando las cantidades coinciden.
* Si se va el Wi-Fi verá una barra naranja "Sin conexión". Espere a que vuelva; el escaneo pendiente se reenvía solo y **no se duplica**.

---

## RECEPCIÓN

Recepción abierta por error (sin pallets recibidos): el supervisor la cancela desde la oficina (`Recepciones → detalle → Cancelar recepción`, con motivo). El folio no se reutiliza y la cancelación queda en auditoría; no afecta inventario.

1. `Almacén → Recibir`. Elija la recepción abierta (contenedor). Si no existe, el supervisor la crea desde oficina.
2. Escanee el **código de barras del producto** (caja o pieza). La pantalla muestra SKU y descripción.
3. Teclee la **cantidad** y la unidad (CAJAS / PIEZAS). Pulse **NUEVO PALLET** para iniciar un pallet o **MISMO PALLET** para agregar al pallet actual (pallet mixto).
4. El sistema crea el **LPN** (`PLT-2026-00000184`). Pulse **Imprimir etiqueta** (nada se imprime solo) y péguela en el pallet **antes** de moverlo.
5. Producto golpeado: marque **DAÑADO** antes de escanear la cantidad; se registra aparte y se abre una incidencia.
6. Al terminar el pallet: **CERRAR PALLET** (ya no acepta más producto y queda listo para ubicar).
7. Al terminar el contenedor: **COMPLETAR RECEPCIÓN**. Si hay faltantes o sobrantes aparecerá la comparación *Esperado vs Recibido*; confirme para que se generen las incidencias.

**Me equivoqué (producto escaneado dos veces, cantidad de más):** en la pantalla del pallet registrado, botón **Me equivoqué: deshacer este registro**; o en la pantalla de escaneo, en *Contenido del pallet actual*, toque **✕ Quitar** junto al producto e indique cuántas piezas quitar (todas = el producto sale del pallet). Se puede corregir mientras el pallet siga en el andén, aunque ya esté cerrado; si el pallet queda vacío se cancela. Una vez ubicado en rack ya no se corrige aquí: use *Re-recibir tarima* o un conteo.

Errores comunes: `Código no encontrado` (producto sin código de barras registrado → avisar a inventarios), `SKU no esperado` (se recibe pero queda marcado con incidencia).

## DEVOLUCIÓN RÁPIDA (handheld)

Para las devoluciones de una o pocas piezas que llegan al almacén: van **directo a la tarima que ya tiene ese producto**, sin pasar por oficina ni por cuarentena.

1. `Almacén → Devolución`. Escanee la pieza o la caja, o escriba clave o nombre del producto.
2. Capture la cantidad (piezas o cajas). Si viene golpeada, antes marque **Dañada**: en ese caso va al área de devoluciones en una tarima nueva, con incidencia.
3. Elija la tarima destino en la lista (**Tarimas que ya tienen este producto**, ordenadas por ubicación). Nota opcional (cliente, motivo).
4. Lleve las piezas a esa ubicación y **escanee la tarima o la etiqueta de la ubicación** para confirmar. Las piezas quedan disponibles en esa tarima de inmediato.

Cada devolución rápida genera un folio `RET-…` ya cerrado, visible en oficina en *Devoluciones* (sin cliente si no se capturó), con el movimiento y la auditoría a nombre de quien la registró. Si no hay ninguna tarima guardada con ese producto, recíbala por *Recibir* como un pallet nuevo.

## CALENDARIO DE ENTREGAS (pizarrón en la TV)

Sustituye al pizarrón de la puerta: `Almacén → Entregas`.

1. **Nueva entrega**: cliente (se puede escribir libre o elegir del catálogo), fecha, hora opcional y notas (naves, sucursales, horarios: "Nave 1 5:00pm · Sta. Bárbara 8:00am"). Cualquier usuario del almacén puede capturar y editar.
2. La lista muestra las entregas por día (HOY / MAÑANA / ATRASADA). Botones **Entregado**, **Editar** y **Quitar**.
3. **Ver en TV**: un supervisor genera el **enlace del tablero** (una sola vez) y se abre en el navegador de la TV o de la computadora conectada a ella, en pantalla completa. El tablero se actualiza solo cada 30 segundos y no pide usuario: el enlace es de solo lectura y solo muestra el calendario. Si el enlace se filtra, se revoca y se genera otro.
5. **TV Roku**: no tiene navegador; se instala el tablero como app propia. En *Ver en TV* un supervisor descarga `tablero_roku.zip` (trae su enlace). En el Roku se activa el modo desarrollador (control: Inicio ×3, Arriba ×2, Derecha, Izquierda, Derecha, Izquierda, Derecha), se pone contraseña y se anota la IP; desde una PC de la misma red se abre `http://IP-del-Roku` (usuario `rokudev`), Upload → el zip → Install. La app "Tablero de entregas WMS" queda al final de los canales; se desactivan protector de pantalla y apagado automático y se deja abierta. Se actualiza sola cada 30 segundos.
4. **TV siempre encendida con el calendario**: lo recomendado es una PC o mini PC con Windows conectada por HDMI a la TV. En *Ver en TV* se descarga `tablero_tv.bat`; con un doble clic la PC deja de apagar la pantalla y de suspenderse, se copia a la carpeta Inicio y abre el tablero en pantalla completa (kiosco) cada vez que se enciende. En la TV se desactiva el apagado automático por inactividad. Alternativa: Android TV con la app *Fully Kiosk Browser* apuntando al enlace (con "mantener pantalla encendida" y arranque automático). El navegador de la propia TV no es recomendable: suele suspenderse. El tablero mantiene la pantalla despierta cuando el navegador lo permite, sigue mostrando la última información si se cae la red y se actualiza solo cuando hay una versión nueva del WMS.

## PUT-AWAY (ubicar pallets)

**Planear el acomodo de toda una recepción** (sin escanear una por una): en oficina, en la recepción, la tarjeta **Acomodo: dónde va cada tarima** lista todas las tarimas con su contenido, dónde están y su destino; con **Elegir destino** se busca la ubicación (por código, ej. R03-N02 o PISO-B) y se asigna. En el handheld está lo mismo en `Almacén → Acomodo por lote`: se elige la recepción **o el armado** (las tarimas producidas en Armado también entran aquí), se toca cada tarima y se le pone destino. En oficina, la misma tarjeta aparece en el armado recién registrado. Después el montacarguista confirma cada tarima en **Ubicar** escaneando la tarima y la ubicación asignada. Los destinos que el sistema **sugiere** solo por su cuenta no apartan el hueco: mientras el acomodo no esté hecho, cualquier hueco libre se puede elegir para otra tarima (la que lo tenía sugerido recibe otra propuesta). Un destino **elegido** por una persona, o una tarima que ya va en camino, sí aparta el hueco. Al terminar de asignar, **Cerrar acomodo**: todas las tarimas pendientes quedan **ubicadas en su destino en el sistema** sin escanearlas (mismo efecto que confirmar cada una en Ubicar; en el mapa se ven ocupadas). Hágalo cuando físicamente ya estén o vayan ahí; lo que no se pueda ubicar (hueco ocupado mientras tanto) se reporta y se corrige. Si prefiere escanear, no cierre: el montacarguista confirma cada tarima en Ubicar. Con **Imprimir etiquetas** (solo cuando se pulsa; nunca automático) se imprime la etiqueta de cada tarima pendiente con su destino ("→ DESTINO …") en la impresora predeterminada, para pegarla y llevar la tarima directo a su lugar.


1. `Almacén → Ubicar`. Escanee el **LPN** del pallet.
2. La pantalla muestra en grande la **ubicación destino** (p. ej. `A-03-R05-N02-P04`) y el contenido.
3. Lleve el pallet y escanee la **etiqueta de la ubicación**.
4. Verde: pallet ubicado. Rojo `UBICACIÓN INCORRECTA`: está en el lugar equivocado; vaya a la ubicación indicada. Si de verdad debe quedar en otro lugar, en la misma pantalla aparece la **autorización de supervisor**: el supervisor teclea ahí mismo su usuario y contraseña (y su código MFA si lo usa) con el motivo, y el pallet se ubica donde se escaneó. Si quien ubica ya tiene permiso de supervisor, solo escribe el motivo y presiona **Autorizar yo mismo**. Ya no hay que copiar ningún ID de oficina (sigue disponible como opción).
5. **Elegir otro destino sin autorización:** antes de escanear, **Otra ubicación (automática)** pide al sistema el siguiente mejor hueco, y **Elegir ubicación de la lista** muestra un menú con las ubicaciones que aceptan el pallet (primero las que ya tienen ese producto, con ocupación `n/capacidad`). Al elegir una, esa pasa a ser el destino y se confirma escaneándola. Solo aparecen ubicaciones válidas (tipo, capacidad, peso, compatibilidad), por eso no requiere supervisor.
6. Nunca deje un pallet sin escanear su ubicación: para el sistema seguiría en el andén.
7. **Acomodo abandonado:** mientras una tarima está "en proceso" de ubicarse, su destino aparece **reservado** en el mapa. Si pasan **4 horas** sin confirmar la ubicación, el sistema suelta el destino solo (la tarima vuelve a pendiente, con el mismo destino como sugerencia) y queda en auditoría como `putaway.expired`. Cualquier operador puede retomar la tarima escaneándola de nuevo en Ubicar; también puede tomar una que otro dejó a medias (queda registrado quién la retomó).

## AUTORIZACIONES DE SUPERVISOR EN EL HANDHELD

Algunas excepciones exigen que un supervisor las apruebe: ubicar un pallet fuera del destino sugerido y verificar un pedido que uno mismo surtió. En ellas el handheld ya no pide un "ID de autorización":

* **Otro supervisor presente**: teclea su usuario y contraseña en el handheld del operador (y su código MFA si lo tiene) y el motivo. Queda registrado como autorizado por ese supervisor; una contraseña equivocada cuenta como intento fallido de login.
* **Quien ejecuta ya es supervisor** (tiene el permiso correspondiente): solo escribe el motivo y aprueba él mismo; en auditoría queda como auto-autorización.
* **ID de oficina**: sigue existiendo (Oficina → Autorizaciones) para quien prefiera ese camino; se captura desplegando "Tengo un ID de autorización".

Regla que se conserva: nadie puede autorizar con sus propias credenciales una excepción que él mismo está ejecutando; para eso está el permiso de supervisor. Cancelar un pedido que ya está en surtido: un supervisor o administrador lo cancela desde oficina con solo el motivo (queda auditado); otros usuarios necesitan la autorización de un supervisor.

## PICKING (surtido)

**La asignación es una sugerencia, no una reserva.** Al asignar inventario a un pedido el sistema solo planea de qué tarimas conviene surtir; esas piezas siguen **disponibles** para cualquier otro pedido, traslado o acomodo y cualquier ubicación con el producto sigue siendo válida para surtir (escaneándola o con *Tomar de otra tarima*). Si al llegar la tarima ya no tiene suficiente porque otro se la llevó, el handheld avisa cuánto queda: se captura eso y el resto se toma de otra tarima. El sistema prefiere planear sobre tarimas que ningún otro pedido tenga planeadas.

1. `Almacén → Surtir` → **Mis tareas** → elija la tarea (pedido) → **INICIAR**.
2. Por cada línea, en orden de ruta (o en el orden que prefiera: el botón **Elegir otro producto** muestra las líneas pendientes y se toca la que se va a surtir):
   * Escanee la **UBICACIÓN** indicada.
   * Escanee el **LPN** del pallet (o el código del producto).
   * Teclee la **CANTIDAD** tomada (cajas/piezas). Si el pedido pide más de ese producto en otras líneas (por ejemplo la línea dice 64 pero la tarima trae 480 y el pedido necesita 516), se puede capturar la tarima completa: el sistema toma las piezas de las otras líneas del producto (que se recortan o desaparecen) y avisa cuántas venían de ahí. Solo rechaza cuando el pedido ya no necesita tantas o la tarima no las tiene.
3. Si el sistema pide un pallet completo, escanee el LPN y confirme la cantidad total: ese pallet será el que se embarca.
4. Si es parcial, el producto va al **pallet de salida** que indica la pantalla (LPN nuevo): pegue su etiqueta.
5. Errores: `UBICACIÓN INCORRECTA`, `SKU INCORRECTO`, `CANTIDAD EXCEDIDA` bloquean y suenan. Corrija y repita. Excepción: si la ubicación escaneada **tiene una tarima del mismo producto**, el sistema no rechaza: cambia la línea a esa tarima (avisa *TARIMA CAMBIADA*) y se sigue escaneando ahí; lo ya surtido de la tarima original queda registrado y, si la nueva no alcanza, el resto sigue en la original. Si la tarima esperada fue movida en el sistema y se escanea donde está ahora, también se acepta.
6. Si no hay producto suficiente: **no invente cantidades**. Surta lo que sí haya (o nada) y, si tampoco hay en otra tarima (**Tomar de otra tarima**), pulse **NO HAY / FALTANTE**, elija el motivo (no hay producto, dañado, no encuentro la tarima, otro) y confirme. La línea se cierra con lo surtido (puede ser 0), lo que faltó se libera de la reserva, se abre una incidencia de surtido incompleto y la tarea sigue con la siguiente línea. El pedido queda con menos piezas que las pedidas; oficina decide si se ajusta el pedido (**Ajustar cantidades**) o se surte después.
7. La tarea termina sola cuando todas las líneas están completas.

## STAGING

**Una tarima surtida nunca ocupa una posición de rack.** En cuanto se confirma un surtido (cada escaneo de cantidad, aunque al pedido le falte mercancía), las tarimas de salida del pedido que seguían registradas en una posición de rack pasan al **carril de staging del pedido** (se le asigna uno si hay libre) o, si todos los carriles están ocupados, al **andén de salida** (HID-SAL-01). La posición del rack queda libre en ese momento para el acomodo. La tarima sigue "en surtido" hasta que se escanee en su carril (paso siguiente); movimiento PICK_RELEASE en el historial.

1. `Almacén → Staging`. Escanee el **LPN** del pallet surtido.
2. Escanee el **carril de staging** que indica la pantalla (cada pedido tiene el suyo). Carril equivocado = rojo.
3. Cuando todos los pallets del pedido están en su carril, el pedido pasa a *Listo para verificar*.

## TARIMAS DE SALIDA: CERRAR, DESTINO Y DIVIDIR

Lo suelto que se surte (piezas o cajas que no son tarima completa) cae en la **tarima de salida abierta**, que se ve en amarillo arriba de la pantalla de Surtir. Cuando esa tarima ya no admite más (altura) o lo que sigue va a otro CEDIS/tienda, el surtidor toca **Tarima llena / va a otro lado → cerrar y abrir otra**, escribe opcionalmente la **entrega** (CEDIS o tienda) y confirma: se imprime la etiqueta (con PEDIDO, CLIENTE y ENTREGA) y lo siguiente que surta cae en una tarima nueva. Así el número de LPN coincide con las tarimas físicas. Las tarimas completas ya están cerradas; su entrega se pone al final con **Destino**. Al terminar el pedido la pantalla lista todas las tarimas con su entrega, y cada una tiene **Destino** y **Etiqueta**.

`Almacén → Dividir tarima`: parte de una tarima de salida (surtida o ya en staging) pasa a otra tarima del mismo pedido: **tarima nueva** (se crea el LPN y se imprime su etiqueta, con entrega opcional) o **a otra tarima del pedido** (se escanea; debe estar en el mismo lugar). Se usa cuando el cliente pide la división después de surtir (altura, destino) o cuando faltó cerrar tarimas. El pedido no cambia: solo se reparte. Nunca se mezclan pedidos en una tarima.

## ARMADO DIRECTO PARA UN PEDIDO

En Armado, al escribir "para qué", se puede indicar **¿Es para un pedido?** con el número del pedido (también al confirmar un armado en dos tiempos). Las tarimas producidas nacen como tarimas de salida **ya surtidas para ese pedido** (sin tarea de acomodo), se les asigna el carril de staging y su etiqueta dice PEDIDO y carril. El sistema no deja producir para el pedido más de lo que pide: el sobrante se arma aparte, sin pedido, y va a existencia con acomodo.

## CANCELAR UNA RECEPCIÓN CON TARIMAS (solo administrador)

Cualquier usuario que cierra recepciones puede cancelar una recepción **vacía**. Una recepción que ya tiene tarimas la cancela solo el administrador (botón **Cancelar recepción** en la recepción, con motivo): el inventario de todas sus tarimas se revierte (movimiento RECEIPT_UNDO), las tarimas quedan canceladas (estén en el andén o ya acomodadas en rack) y se cancelan sus acomodos pendientes. Se rechaza si alguna tarima está asignada a un pedido, surtida o en traslado: primero hay que liberarla. Queda auditado y se abre una incidencia con el detalle. Permiso `receiving.cancel_received`, solo del rol ADMIN.

## QUÉ PASA CON LA MERCANCÍA AL CANCELAR UN PEDIDO SURTIDO

Cada pieza regresa a la **tarima y posición de donde se surtió**, revirtiendo los movimientos de surtido del más reciente al más antiguo. Las tarimas completas que se llevaron tal cual vuelven a ser tarimas de existencia: si siguen en su posición no se genera nada; si ya se movieron (staging), reciben tarea de acomodo con su posición original como sugerencia (si está libre). La tarima de salida queda vacía y se consume. Solo lo que no se pueda rastrear (tarima de origen ya embarcada o cancelada) se queda en la tarima de salida como existencia con tarea de acomodo.

## AJUSTAR CANTIDADES DE UN PEDIDO YA SURTIDO (solo administrador)

**Cambiar el modelo de una línea**: en la tabla de líneas del pedido, botón **Cambiar modelo** (administrador). Se busca el modelo nuevo por clave o nombre, se indica cuántas piezas y el motivo. La línea vieja queda en 0 (lo ya surtido regresa a su tarima y posición), el modelo nuevo entra al pedido (o se suma si ya estaba) y queda por asignar y surtir como siempre. Sirve en cualquier estado antes de cargar; queda auditado y abre una incidencia.

En oficina, en el pedido, botón **Ajustar cantidades** (sirve en cualquier momento: recién capturado, asignado, en surtido o surtido): se escribe la nueva cantidad requerida (en piezas) solo en las líneas que cambian —puede ser menor a lo pedido o 0—, se pueden agregar productos, y se da el motivo. Atajos: **Dejar solo lo surtido** pone cada línea en lo ya surtido (para cerrar un pedido parcial), **Todo en 0**, y por línea los botones **0** y **= surtido**. En un pedido que aún no se surte, bajar la cantidad libera la asignación y recorta la tarea de surtido. Si la nueva cantidad es menor a lo surtido, el sobrante **regresa a la tarima y posición de donde se surtió** (si esa tarima ya no existe o su posición está ocupada, queda en una tarima con tarea de acomodo). Si es mayor (o se agrega un modelo), el sistema asigna el inventario en ese momento y pone las líneas nuevas directamente en la tarea que el surtidor tiene abierta (o crea la tarea si no hay una); si no hay existencia de algo, lo avisa y queda por asignar. Cero elimina la línea (sus piezas regresan a existencia). Lo verificado se vuelve a verificar. Queda auditado con el motivo y se abre una incidencia. No aplica a pedidos cargados, embarcados o dentro de un embarque. Permiso `orders.adjust`, solo del rol ADMIN.

## REABRIR UN PEDIDO CERRADO (solo administrador)

En el pedido, botón **Reabrir pedido** (en pedidos cancelados o entregados), con motivo. Cancelado: vuelve a ACEPTADO con sus líneas. Entregado: todo lo que salió regresa a sus tarimas (lo surtido a sus tarimas de salida, en su carril si siguen ahí; lo descontado de existencia vuelve como disponible) y el pedido queda surtido, parcial o aceptado según lo que regresó. No se puede reabrir un pedido cuyo camión ya salió con embarque. Queda auditado y abre una incidencia.

## PEDIDO ENTREGADO FUERA DE FLUJO (solo administrador)

Cuando un pedido ya salió sin pasar por staging/verificación/carga, el administrador entra al pedido en oficina y toca **Marcar como entregado (fuera de flujo)** con el motivo. Si se entregó **con otra mercancía** (o ya salió por otro lado) marque la casilla **No descontar inventario**: el pedido queda ENTREGADO, nada sale del inventario, lo surtido regresa a sus tarimas y posiciones y las reservas se liberan. El inventario se descuenta como embarcado desde donde esté (lo surtido, lo asignado y, si falta, la existencia disponible); lo que no exista queda en una incidencia de severidad alta; el pedido pasa a SHIPPED y se libera su carril. Queda auditado con el usuario y el motivo. Permiso `orders.force_deliver`, solo del rol ADMIN.

## VERIFICACIÓN (doble validación)

Quien verifica **no puede ser quien surtió**. Si el sistema le dice `SURTIDOR = VERIFICADOR`, pida a otro compañero o al supervisor.

1. `Almacén → Verificar` → pedido → **INICIAR**.
2. Por cada pallet del carril: escanee el **LPN**, escanee el **producto**, teclee la **cantidad** que ve. El sistema no muestra lo esperado (conteo ciego).
3. Cuando todo cuadra, **COMPLETAR** → *VERIFICADO*. Si algo no coincide: *FALLIDA*, se abre una incidencia y el supervisor decide (resurtir o corregir).

## CARGA DEL CAMIÓN

1. `Almacén → Cargar` → elija el embarque (transportista, placas).
2. Escanee cada **LPN** al subirlo al camión. La pantalla muestra cargado/pendiente por pedido.
3. Pallet ya cargado → `YA CARGADO`. Pallet de otro pedido/embarque → `EMBARQUE INCORRECTO` (se abre incidencia). Pedido sin verificar → no se puede cargar.
4. Si subió un pallet por error: **DESCARGAR** (motivo obligatorio) y vuelva a dejarlo en su carril.
5. La **liberación** la hace el supervisor: solo es posible cuando **cada SKU de cada pedido** tiene cargado exactamente lo requerido. Un total coincidente no basta.

## INVENTARIOS CÍCLICOS

1. `Almacén → Contar` → tarea asignada.
2. En cada ubicación: escanee la **ubicación**, el **LPN**, el **producto** y teclee lo que **realmente ve** (no verá la cantidad del sistema).
3. Al terminar: **FINALIZAR**. Si hay diferencias, otra persona hará el **recuento**. Los ajustes los aprueba el supervisor; nada cambia solo.

## TRANSFERENCIAS Y REABASTO

1. `Almacén → Mover`: escanee el **LPN** y la **ubicación destino** → el pallet queda *en tránsito*.
2. Al llegar, escanee el **LPN** y la **ubicación** → completado. Destino equivocado = rojo. Si no puede completar, pida cancelar (el pallet vuelve a su origen).
3. Reabasto: `Almacén → Reabasto` muestra las caras de picking bajas; **INICIAR** indica qué pallet de reserva llevar; el resto es igual a una transferencia.

## REUBICAR UNA TARIMA (mover en un solo paso)

`Almacén → Reubicar`: escanee la **tarima** ya acomodada; el handheld muestra dónde está, qué contiene y la **lista de posiciones libres que la aceptan**. Elija una de la lista (o escanee la ubicación destino) y confirme: la tarima cambia de posición en ese momento, sin quedar "en tránsito". Queda registrado como un traslado completado (movimientos TRANSFER_START + TRANSFER_COMPLETE). Úselo cuando ya está con la tarima en el destino; si va a dejarla a medio camino, use **Traslados**. Las tarimas del andén no se reubican: se ubican con **Ubicar**. Permiso propio `transfers.relocate`: lo tienen surtidores, montacarguistas, control de inventarios y supervisores; **Traslados** (dos pasos) sigue siendo solo de montacarguistas, control de inventarios y supervisores.

**Posiciones de piso (HID-PISO-…): solo si el operador las elige.** El acomodo automático **nunca** sugiere una posición de piso. En *Ubicar → Elegir ubicación* y en *Reubicar* sí aparecen al final de la lista, marcadas **PISO (solo a petición)**, y también se aceptan escaneándolas. Siguen aplicando las reglas de siempre: solo cajas (grupo CAJAS), capacidad 2 tarimas por posición, nunca revueltas. El administrador marca o desmarca esto por ubicación en *Configuración → Layout → Ubicaciones* con la casilla **Solo si el operador la elige**.

## CONSULTAR (qué contiene una tarima o una ubicación)

`Almacén → Consultar`: escanee un **LPN** y verá su ubicación, estado, lote/caducidad, pedido o recepción, y cada producto con sus piezas. Escanee una **etiqueta de ubicación** y verá las tarimas que hay en ese hueco con su contenido. Solo consulta: no mueve nada.

## CAPTURAR PEDIDO (pedido manual desde el handheld)

`Almacén → Capturar pedido`: número de pedido (la orden de compra del cliente), cliente, y luego escanee cada producto y teclee la cantidad (piezas o cajas); escrito el motivo, **Guardar y surtirlo ahora** (asigna inventario y abre la tarea de surtido a su nombre) o **Solo guardar** (queda aceptado para surtirse después desde Surtir o Nueva tarea). El pedido aparece en la oficina como cualquier otro.

## MERMA / DAÑO (pieza rota o caída al surtir, en staging o al cargar)

`Almacén → Merma / daño`, cualquier operador: escanea la tarima donde está la pieza (de almacén o la tarima de salida del pedido), toca o escanea el producto, teclea cuántas y elige el motivo. Si es tarima de almacén, las piezas se quedan ahí marcadas como DAÑADAS (nadie las surte) hasta que el supervisor decida desecharlas o recuperarlas (Inventario → estado). Si es tarima de salida de un pedido, las piezas dañadas salen del pedido a una tarima nueva DAÑADO en la misma posición, baja lo surtido y la diferencia se vuelve a planear en la tarea del surtidor para que vaya por piezas buenas. Siempre queda incidencia. Si la pieza ya estaba cargada en el camión, primero **Descargar** en Cargar y luego registrar la merma.

Si escaneaste la tarima de almacén pero la pieza ya estaba surtida para un pedido (se cayó armando su tarima), elige el pedido en el desplegable **¿Ya estaba surtida para un pedido?** antes de registrar, o después en **¿A qué pedido afectó esta merma?** → **Abrir pedido y volver a surtir**. El pedido se abre, baja lo surtido y la tarea del surtidor pide las piezas de reemplazo. Al entrar a Merma / daño ves **Tus mermas** de los últimos 14 días: las que no tienen pedido se tocan para elegir el pedido y abrirlo; las que ya tienen pedido te llevan a surtirlo.

## CAJAS (CAPM): SOLO ELLAS VAN A PISO Y NUNCA REVUELTAS

Las cajas organizadoras (claves CAPM…) son el único producto que se acomoda en el piso (HID-PISO-…): el acomodo no ofrece ni acepta piso para otra mercancía (`COMPAT_GROUP_NOT_ALLOWED`). Desde noviembre 2026 el piso tampoco se sugiere solo para cajas: el operador lo elige en la lista (ver *Reubicar una tarima*). En el surtido, las cajas nunca comparten tarima de salida con otra mercancía: si la tarima abierta trae otra cosa, el sistema abre una tarima nueva solo y avisa **TARIMA NUEVA … LAS CAJAS VAN SOLAS**; etiquétala como cualquier otra. Las cajas sí pueden ir a rack.

## RECIBIR: PRODUCTO POR CÓDIGO, CLAVE O NOMBRE; CAJAS × PIEZAS

En Recibir, el producto se puede escanear o escribir (clave o parte del nombre) y tocarlo en la lista. Si un producto no aparece, oficina debe darlo de alta (o esperar la sincronización con SAE, cada 30 min) antes de recibirlo. Para productos sin unidad "caja" configurada, el paso de cantidad tiene **Cajas × piezas/caja**: se teclean las cajas y las piezas por caja y la cantidad total se llena sola.

## RECIBIR UN MODELO EN VARIAS TARIMAS

Con el contador **¿En cuántas tarimas viene?** en más de 1, aparece **Distinta por tarima**: se teclean las piezas de cada tarima (T1, T2, …) y **RECIBIR ASÍ** crea cada tarima con su cantidad exacta; sin esa opción, la cantidad total se reparte en partes iguales. Para corregir una captura de menos en una recepción abierta: en la handheld escanea la tarima en *Corregir otra tarima* y luego el producto (ofrece *Agregar a esa tarima*); en la oficina, ficha de la recepción, botón **Agregar** de la tarima (producto, piezas, cajas). Solo mientras la tarima siga en el andén; si ya está acomodada en el rack, el cambio se hace con un ajuste de inventario.


En Recibir, al capturar la cantidad de un producto nuevo (no al agregar a una tarima abierta), elige **¿En cuántas tarimas viene?** con los botones − / +. La cantidad que tecleas es el TOTAL: el sistema la reparte en partes iguales (el residuo va a las primeras), crea cada tarima ya cerrada con su tarea de acomodo y muestra la lista para **imprimir las etiquetas**. Si una recepción ya se completó o cerró y faltó capturar algo, el administrador la reabre desde la oficina (Recepciones → ficha → **Reabrir recepción**, con motivo): vuelve a "en proceso", se escanea lo que faltó y se completa otra vez.

## DEVOLUCIONES EN VARIAS TARIMAS Y REABRIR DEVOLUCIONES

En la handheld, Devolución → al elegir destino hay dos opciones: **a una tarima que ya tiene el producto** (una o dos piezas, como siempre) o **Tarimas nuevas** con − / + cuando regresan tarimas completas: la cantidad total se reparte en N tarimas nuevas en el área de devoluciones, disponibles y con su tarea de acomodo (si están marcadas como dañadas, quedan DAÑADAS); al final se imprimen sus etiquetas. En oficina, al recibir una línea de una devolución formal, el campo **¿En cuántas tarimas viene?** reparte la línea en una tarima por cada parte (cada una se clasifica sola). Una devolución cerrada la reabre solo el administrador (ficha → **Reabrir devolución**, con motivo). Las devoluciones abiertas (reabiertas o formales) aparecen en la handheld al entrar a Devolución: toca una para **recibir sobre ella** (lo que registres se agrega como línea a esa devolución y queda abierta hasta que la oficina la cierre). Al elegir una devolución abierta, la handheld muestra sus tarimas: con **Separar en N tarimas** la tarima se reparte en partes iguales (cada parte queda como línea propia) y todas reciben tarea de acomodo; con **Elegir ubicación** se escoge de la lista a dónde va cada una, y luego se confirma en Ubicar escaneando la posición. También sirve **Dividir tarima** desde cualquier tarima.

## DIVIDIR UNA TARIMA DE ALMACÉN (se capturó 1 tarima y en realidad son 3)

Si una recepción o un armado se capturó como una sola tarima pero físicamente son varias, no hay que cancelar nada: en la handheld `Dividir tarima`, escanea la tarima de almacén (STORED), elige el producto, teclea cuántas piezas pasan a la nueva tarima y confirma. La tarima nueva nace en el mismo lugar, disponible, con su etiqueta y su propia tarea de acomodo (si la original aún tenía acomodo pendiente); si la original venía de un armado, el armado queda registrado con una tarima más. Repite por cada tarima física adicional. También se puede pasar producto a otra tarima de almacén que esté en el mismo lugar. Desde la oficina: Inventario → ficha de la tarima → botón **Dividir tarima**. Aplica a cualquier tarima de almacén o de salida, venga o no de un armado.

## UNIR TARIMAS (tarimas chicas del mismo modelo)

Cuando quedan tarimas con pocas piezas del mismo modelo, en la handheld `Unir tarimas`: escanea la tarima chica (la que se vacía) y luego la tarima destino (de almacén; puede tener otros modelos: queda una tarima mixta y el surtido la encuentra por producto). Todo lo que tenía la chica pasa a la destino; la chica desaparece y su posición queda libre. Físicamente las piezas se llevan a donde está la tarima destino y se retira la etiqueta de la chica. El sistema no deja unir si la tarima chica tiene surtido planeado (primero se surte o se replanea), si tiene piezas dañadas o bloqueadas, o si la destino está vacía. Desde la oficina: Inventario → ficha de la tarima → **Unir a otra tarima**. Lo contrario es `Dividir tarima`.

## EMBARCAR: CONFIRMAR QUE EL PEDIDO YA SALIÓ (segunda etapa del surtido)

Un pedido **surtido** sigue contando como inventario del almacén (en las tarimas de salida) hasta que alguien confirma que salió. `Almacén → Embarcar` lista los pedidos surtidos que siguen en el almacén (el número naranja del botón son los que faltan). Abra el pedido y conteste:

* **Sí, ya fue embarcado** → segundo toque **Confirmar: sale del inventario**. Las piezas surtidas salen del inventario, las tarimas de salida quedan embarcadas y el pedido pasa a *Embarcado* con fecha y quién lo confirmó. Si se surtió menos de lo pedido, el faltante queda anotado en el pedido. No se puede deshacer desde el handheld.
* **Aún no · sigue en el almacén** → el pedido se queda en la lista para confirmarlo después.

**Revisión pedida por oficina:** el supervisor puede pedir a una persona que revise los pedidos surtidos pendientes (`POST /api/orders/ship-review`). Mientras esa persona tenga pedidos por contestar, el handheld la lleva a *Embarcar* y **no abre ninguna otra función** hasta que conteste cada uno (sí / aún no).

## RE-RECIBIR UNA TARIMA (tarima revuelta o mal capturada)

**Caja incompleta ya surtida (protocolo):** si el surtidor o el cargador encuentra que una caja ya surtida trae menos piezas, en `Almacén → Re-recibir tarima` escanea la **tarima de salida** del pedido, escanea el producto y teclea las piezas que de verdad trae, con el motivo. El sistema descuenta de la tarima de salida las piezas que no existen, baja lo surtido de esa línea, vuelve a planear la diferencia y la mete a la tarea abierta del surtidor (o crea la tarea) para que vaya por ellas; queda incidencia de caja incompleta. Si se descubre antes de capturar la cantidad, basta con capturar las piezas reales y completar con *Tomar el resto de otra tarima*. Las piezas de más no se registran aquí (se capturan surtiendo).

`Almacén → Re-recibir tarima` (también desde Nueva tarea): escanee el **LPN**, luego escanee **cada producto que trae de verdad** y teclee su cantidad (lo que no escanee se toma como que no está), escriba el motivo y registre. Si su rol aprueba ajustes (supervisor, control de inventarios), el sistema corrige la tarima al momento, con incidencia y auditoría. Si no, queda como **solicitud** para oficina (menú *Solicitudes*): el conteo es **solo de esa tarima** (las demás tarimas de la misma posición no se tocan), compara todo lo que el sistema tiene en ella contra lo que usted escaneó y el inventario no cambia hasta que el supervisor la aprueba. Si la misma tarima se vuelve a contar, la solicitud anterior se cierra sola como sustituida.

**Tarimas que oficina pide contar:** arriba de esa pantalla aparece la lista *Oficina pide contar estas N tarima(s)* (y un número naranja en el botón del menú) con la tarima, su ubicación y el motivo. Vaya a la tarima, tóquela en la lista o escanéela, y capture lo que de verdad trae. Al registrar, sale de la lista. Oficina la pide desde *Solicitudes* con **Que la cuenten de nuevo** (rechaza la solicitud vieja y manda la tarima al handheld) cuando el conteo ya no sirve porque la tarima se movió o se surtió después.

**Nueva recepción desde el handheld**: `Nueva tarea → Recibir mercancía`, escriba el motivo y listo: la recepción se abre en el andén de recibo del almacén (el que esté libre) y pasa directo a `Recibir`. No hay que escanear el andén.

## SOLICITUDES DEL PERSONAL (oficina: aprobar o rechazar)

Menú de oficina **Solicitudes** (junto a Tablero; el número naranja son las que esperan). Ahí cae todo lo que un operador pide desde el handheld y necesita la decisión de un supervisor o del administrador. Hoy: las **re-recepciones de tarima** hechas por alguien sin permiso de ajuste y los **conteos con diferencias**.

Cada solicitud muestra quién la hizo, cuándo, su motivo y, por producto: lo que **el sistema tenía**, lo que **el operador contó**, la **diferencia** y lo que la tarima **tiene hoy**.

* **Aprobar**: el inventario de la tarima queda como lo contó el operador (ajuste auditado con el usuario que aprueba, con su incidencia). No hace falta el segundo conteo: la revisión de quien aprueba lo sustituye.
* **Rechazar** (con motivo): el inventario no cambia y la solicitud se cierra.
* **Vencida**: si la tarima se movió, se surtió o cambió después de que el operador la contó, la solicitud ya no describe lo que hay; el botón Aprobar se apaga y solo se puede rechazar (**Rechazar las vencidas** las cierra todas de una vez). Si la diferencia sigue, el operador re-recibe la tarima otra vez.

La misma pantalla trae accesos con contador a lo demás que espera atención: incidencias abiertas, recepciones por cerrar, devoluciones en inspección y armados en proceso. Permiso: `counts.approve` (supervisor y administrador).

## UNIR DOS CLAVES DEL MISMO PRODUCTO (supervisor o administrador)

Pasa cuando la mercancía se cargó con una clave (por ejemplo la del cliente, `513637`) y la caja o SAE la conocen con otra (`TZED14A`): el sistema las ve como dos productos, uno con toda la existencia y otro en ceros. Un pedido capturado con la clave en ceros no se puede surtir y un conteo hecho con ella sale como "falta todo de uno y sobra todo del otro".

Se unen con `POST /api/skus/merge` `{ from_code, into_code, reason }` (permiso `masterdata.manage`): `from_code` es la clave duplicada (la que está en ceros) e `into_code` la que tiene la existencia.

* La clave duplicada **no se borra**: queda inactiva, apuntando a la otra. Escanear su caja, su GTIN o teclear su clave lleva al producto que tiene la existencia, y la sincronización con SAE ya no la vuelve a crear como producto aparte.
* Solo se puede unir una clave **sin existencia y sin movimientos**. Si ya tiene mercancía, primero se pasa con un conteo.
* Si las dos claves dicen distinta cantidad por caja, no se unen hasta corregir el empaque.
* Las órdenes de compra abiertas sin recepciones y los pedidos que nadie ha empezado pasan a la clave que queda.
* Los pedidos **ya en proceso** no se tocan: la respuesta los lista (`orders_in_process`) para corregirlos uno por uno (ver *Pedido entregado que no se surtió en sistema*).
* Las solicitudes de conteo que estaban esperando decisión se corrigen solas: lo contado con la clave duplicada se suma al producto que queda; si con eso ya no hay diferencia, la solicitud se cierra.
* Queda en bitácora como `sku.merge` con el motivo.

## PEDIDO ENTREGADO QUE NO SE SURTIÓ EN SISTEMA (supervisor o administrador)

Pasa cuando el pedido salió completo pero el sistema no dejó surtir alguna línea (por ejemplo, se capturó con una clave en ceros que después se unió a la que sí tiene existencia). La mercancía ya no está, pero las tarimas de donde salió siguen "llenas" en sistema y el pedido sigue abierto.

1. Se ubican las tarimas de donde salió (un conteo de esas tarimas lo dice: les falta justo lo entregado).
2. Se registra el surtido con `POST /api/orders/delivered-picks` `{ order_id, reason, picks: [{ sku_code, lpn_code, qty }] }` (permisos `picking.assign` y `orders.manage`). Cada renglón es un surtido normal: las piezas pasan de la tarima indicada a una tarima de salida del pedido. Las líneas capturadas con una clave ya unida pasan solas al producto que queda. No cambia lo pedido, no se puede registrar más de lo que al pedido le falta ni más de lo que la tarima tiene, y no se usa si el pedido tiene una tarea de surtido abierta.
3. El pedido queda **Surtido** y se cierra con **Embarcar** como cualquier otro.
4. Las solicitudes de conteo de esas tarimas se revisan: si con el surtido ya cuadran, se rechazan con el motivo (no hay nada que ajustar).

Queda en bitácora como `order.delivered_picks_registered` con el motivo, las tarimas y las piezas.

## NUEVA TAREA (el operador crea su propia tarea)

`Almacén → Nueva tarea` permite empezar trabajo sin esperar a que el supervisor lo asigne: **recibir mercancía** (abre una recepción en el andén que escanee), **surtir un pedido** (escanee o escriba el número; si el pedido ya existe el sistema asigna inventario y la tarea queda a su nombre; si **no existe**, elija el cliente y el pedido se crea ahí mismo en **surtido libre**), **contar una ubicación** (conteo a ciegas de ese hueco) o **ubicar una tarima** que quedó sin tarea de acomodo. Siempre pide **para qué** se hace (mínimo 5 letras): queda en la tarea y en la auditoría con su usuario. Solo puede crear tareas del tipo que su rol ejecuta.

## ELEGIR LA TARIMA AL SURTIR

En cualquier paso de una línea de surtido, el botón **Tomar de otra tarima** muestra una lista con las demás tarimas que tienen ese producto (LPN, ubicación, piezas disponibles). Al elegir una, la línea se reasigna a esa tarima y el surtido sigue en su ubicación; la tarima original vuelve a quedar disponible.

**Buscar un producto por nombre**: en los campos de producto del handheld (surtido libre, capturar pedido, re-recibir) se puede escanear la caja o escribir dos o más letras de la clave o del nombre; aparece la lista de coincidencias y se elige con un toque.

**Cuando la tarima no alcanza** (por ejemplo la línea pide 30 y en la tarima solo hay 18): en el paso de cantidad se surte lo que hay (18). La línea queda abierta con lo que falta y aparece el botón **Tomar el resto (12) de otra tarima**. Al elegir la otra tarima, lo ya surtido queda registrado de la primera y el resto se convierte en una **línea nueva** en la tarima elegida (con su ubicación y LPN). Si la segunda tampoco alcanza, se surte lo que tenga y se repite con una tercera. En cada división el sistema levanta una incidencia de *diferencia de inventario* sobre la tarima que no alcanzó, para que se revise su existencia real.

En **surtido libre**, además de escanear un LPN, se puede escanear o escribir el **producto**: aparece la lista de tarimas que lo tienen para elegir una.

## SURTIDO COMPARTIDO (varias personas en el mismo pedido)

En `Surtir` todos los surtidores ven todos los pedidos abiertos, con el nombre de quien lo empezó. Cualquiera puede entrar al mismo pedido: cada línea (o tarima, en surtido libre) queda a nombre de quien la escanea y el sistema no deja que dos personas trabajen la misma línea; el handheld le propone a cada uno la siguiente línea libre. El pedido se cierra cuando todas las líneas están surtidas (o, en surtido libre, cuando alguien lo cierra). Si no hay carril de staging libre, el surtido sigue igual: el carril se asigna cuando se libera uno o, si no, el carril donde llegue la primera tarima queda como carril del pedido (un carril ocupado por otro pedido se rechaza).

## SURTIDO LIBRE (pedido armado con el escáner, en varios momentos)

Para pedidos que no vienen de la plataforma: en `Nueva tarea → Surtir` con un número nuevo, elija el cliente y escriba para qué. La tarea queda en `Surtir` marcada **SURTIDO LIBRE**.

1. Escanee la **tarima** que va al pedido. Si es de un solo producto, elija **Tarima completa** o **Solo una cantidad…** (piezas o cajas); si es mixta, solo completa.
2. Cada tarima escaneada queda asignada y surtida al pedido en ese momento; las líneas del pedido se construyen con lo que escanea.
3. Puede **Guardar y seguir después**: la tarea sigue en "Mis tareas" y se puede continuar otro día. Nadie más la ve como pendiente.
4. Al terminar, **Cerrar surtido**: el pedido queda surtido y sigue el flujo normal (staging, verificación, carga). No se puede cerrar sin al menos una tarima.
5. **Editar**: en la lista de tarimas surtidas, **Quitar** regresa esa tarima (o esa cantidad) a su lugar en el inventario; para cambiar una cantidad, quítela y vuelva a escanearla.
6. **Eliminar el surtido**: botón rojo al final, pide el motivo. Todo lo escaneado regresa al inventario, la tarea se cancela y, si el pedido nació en el handheld, el pedido queda cancelado. Queda en auditoría con su usuario.

## ARMADO (insumo → producto terminado)

Cuando un insumo se transforma en producto terminado (cuerpos de sartén en master de 24 → sartenes armados en cajas de 12) el pallet de insumo **se consume** y **nacen pallets nuevos**, aunque salgan más tarimas de las que entraron. Si el cuerpo y el sartén armado **usan la misma clave** (caso actual), el sistema lo registra como **reempaque**: la existencia no cambia, solo el empaque y el número de tarimas.

**Cuerpos sin armar**: al recibirlos, bloquee el pallet (`Inventario → LPN → Bloquear`, motivo "sin armar") para que el surtido nunca lo tome como producto terminado. El armado consume pallets bloqueados sin necesidad de desbloquearlos; las tarimas nuevas nacen disponibles.

1. Lleve el pallet de insumo a la **estación de armado** (zona `ARM`) con un traslado normal.
2. `Almacén → Armado`: escanee la **estación**, luego cada **LPN de insumo** y las **piezas consumidas** (puede agregar varios: mangos, tornillería). "Listo, sin más insumos".
3. Escanee el **producto terminado** (caja, clave SAE o GTIN) y capture las **tarimas** que salieron y las **piezas por caja** de este armado (el factor de empaque es de la corrida, no del catálogo). Las tarimas no tienen que ser iguales: en la lista *Cajas por tarima* se edita cada una (por ejemplo 70 + 70 + 30); *Cajas en todas* llena todas con el mismo número y *+ Agregar tarima* añade otra.

**Armado en dos fases (lo normal en piso):**

* **Surtir para armar**: `Almacén → Armado → Surtir para armar`. Escanea las tarimas de cuerpos (con las piezas que se llevan), el producto que va a salir y el para qué. La estación no se escanea: se usa la mesa de armado del almacén (zona ARM) en automático; si algún día hay varias mesas, el botón *Escanear otra* permite elegirla. Las tarimas **salen del rack a la estación** (así se ven en el mapa) y quedan **apartadas**: ningún pedido las puede surtir ni nadie las puede mover. El armado queda con folio en *Armados en proceso*.
* **Confirmar armado**, cuando terminen (ese día u otro, cualquier usuario): en la portada de Armado toca el armado abierto → por cada tarima captura **cajas completas**, las **piezas de la caja incompleta** si la hay (por ejemplo 59 cajas de 12 y una caja con 10) y las **defectuosas** que salieron en esa tarima, con su motivo. La pantalla muestra consumido, producido y defectuosas; si aún faltan piezas por explicar, el siguiente paso las registra como merma adicional con motivo → **Confirmar armado**. Ahí se consumen los cuerpos, nacen las tarimas nuevas con etiqueta y tarea de acomodo, y las defectuosas quedan como incidencia. Al ubicar las tarimas nuevas se elige la posición de la lista como en cualquier acomodo.
* **Cancelar** un armado abierto (botón en la lista, con motivo): las tarimas se desbloquean y reciben tarea de acomodo para regresar al rack.

**Sets y baterías (kits).** Cuando el producto terminado se arma con varios productos distintos (una batería de 12 piezas con sartenes y cacerolas, un set de 3 sartenes), el administrador captura en el catálogo qué lleva **una unidad** (*Catálogo → SKU → Set / batería: componentes*). Con eso el Armado funciona como "fusionar artículos": se surten las tarimas de cada componente, se escanea el set como producto terminado y se captura cuántos sets salieron. El sistema **solo acepta componentes del set**, avisa si falta alguno y exige que lo consumido cuadre: cada componente debe sumar *sets × piezas por set*; las piezas de más se declaran **defectuosas** (merma). El handheld muestra, al elegir el set, cuántos sets completos alcanzan con lo surtido. En *Surtir para armar* la respuesta ya indica cuántos sets permiten los componentes apartados. Los sets no se anidan (un set no puede ser componente de otro).

* **Cambiar el destino de una tarima ya armada y reimprimir**: en la portada de Armado, *Armados terminados* → toca el armado → en cada tarima **Cambiar ubicación** (lista de posiciones válidas, primero las que ya tienen el producto) y **Reimprimir con la nueva ubicación**. La etiqueta LPN imprime el destino (línea DESTINO y pie "→ DESTINO …") mientras la tarima tenga acomodo pendiente.
* *Armado inmediato* sigue disponible para cuando ya está todo armado y se captura de una vez.
4. **Merma**: si se consumieron más piezas de las que salieron, capture la diferencia y el motivo; queda como incidencia. Con un solo insumo la cuenta debe cuadrar: consumido = producido + merma.
4b. **Para qué**: escriba el motivo del armado (obligatorio, mínimo 5 letras); queda en la orden y en la auditoría.
5. Confirme. El sistema crea los LPN nuevos: **imprima y pegue** cada etiqueta en su tarima. Cada tarima trae ya su **tarea de acomodo**: en `Ubicar`, escanee el LPN y llévelo a donde indique.

El pallet de insumo que quedó en cero aparece como `CONSUMIDO`; si sobraron piezas, sigue disponible en su ubicación.

## INCIDENCIAS

Cualquier operador puede **reportar** (`Incidencias → Nueva`): tipo (faltante, sobrante, SKU incorrecto, dañado, diferencia, ubicación incorrecta, etiqueta, pallet perdido, error de surtido/carga, otro), descripción, foto. Ponga siempre el LPN o la ubicación. El supervisor asigna y resuelve.

## Qué NO hacer
* Mover un pallet sin escanear destino.
* Tapar o despegar etiquetas de LPN; si se daña, pida **reimpresión** (queda registrada).
* Usar la cuenta de otro compañero: cada movimiento queda a nombre de quien está conectado.
* Teclear códigos a mano cuando se puede escanear.

### Impresora Zebra por USB desde el navegador

Si la PC de la Zebra usa otra app de etiquetas por WebUSB (driver WinUSB), la estación del WMS se abre en Chrome/Edge en esa PC: Impresoras → Generar token → **Abrir estación USB con este token** → Elegir la Zebra; después se conecta sola cada vez que se abre (y al prender la PC con `estacion_wms.bat` en la carpeta Inicio). Detalle en `docs/ZEBRA_SETUP.md`.
