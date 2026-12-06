# Guía de inicio en el iPad · SGI Di Égida

> Hecha a partir del código de este repositorio (diciembre de 2026), para el personal de barra y cocina que opera desde el iPad.
> Los nombres de pantallas, botones y mensajes se escriben tal como aparecen en la app. Lo que no se pudo confirmar en el código está marcado con **⚠️ POR CONFIRMAR**.
> La instalación técnica del servidor (Supabase, Vercel) quedó al final, en el **Anexo A**, para quien administra.

---

## 1. ¿Qué es esta app y para qué sirve?

SGI Di Égida es la app de inventario de barra y cocina. Desde el iPad se recibe mercancía de los proveedores (con foto de la factura), se producen lotes con su ficha técnica, se trasladan productos entre zonas, se reportan pérdidas y se **cuenta el inventario por zona**.
Cada movimiento queda en el kardex, a nombre de quien lo registró.

- **Se instala en el iPad** como una app más, con su ícono en la pantalla de inicio. No viene de la App Store: se agrega desde Safari.
- **Solo registra con internet.** Sin conexión no se guarda nada; lo que lleva a medias (un conteo, una recepción) sigue guardado en el iPad.
- **El iPad se puede compartir.** Cada persona entra con su usuario, y la sesión se cierra sola tras **15 minutos** sin uso.

---

## 2. Instalar la app en el iPad

> Se hace una sola vez por iPad. No necesita cuenta de Apple ni App Store.

### 2.1 Qué necesita

- Un **iPad con internet** (wifi del restaurante).
- **Safari**, el navegador que viene en el iPad.
- La **dirección de la app**. ⚠️ POR CONFIRMAR: la dirección pública de Vercel no está escrita en el código. Pídasela a administración y anótela aquí: `https://______________________`
- Su **usuario y contraseña**, que los crea administración (vea 3.2).

### 2.2 Pasos

1. Abra **Safari** en el iPad.
2. Escriba la dirección de la app en la barra de arriba y entre. Aparece la pantalla **SGI Di Égida** con **Usuario** y **Contraseña**.
3. Toque el botón **Compartir** de Safari (el cuadrado con una flecha hacia arriba, arriba a la derecha).
4. Baje en la lista y toque **Agregar a inicio**.
5. El nombre ya viene como **SGI Di Égida**. Toque **Agregar**.
6. En la pantalla de inicio del iPad aparece el ícono **SGI Di Égida** (verde con el monograma). De aquí en adelante, abra la app desde ese ícono, no desde Safari.

### 2.3 Cómo saber que quedó bien

- Al tocar el ícono, la app abre **a pantalla completa**, sin la barra de direcciones de Safari.
- Funciona con el iPad **horizontal o vertical**; la pantalla se acomoda sola (vea 3.4).
- Si entra y ve **Inicio** con el menú de su rol, quedó lista.

### 2.4 Permiso de la cámara

La cámara se usa para la **foto de la factura** en **Recibir** y para **Escanear** códigos de barras y etiquetas de lote (en **Contar**, **Recibir** y **Producir**).

- La primera vez, el iPad pregunta si la app puede usar la cámara: toque **Permitir**.
- Si lo negó, la app avisa: «No hay permiso para usar la cámara.». Para darlo: **Ajustes → Safari → Cámara → Permitir** (o, en Safari, toque **«aA»** en la barra de dirección → **Ajustes del sitio web** → **Cámara**). Luego vuelva a abrir el escáner.
- ⚠️ POR CONFIRMAR: el texto de la app da esa ruta para iPhone; en el iPad los menús se llaman igual, pero no se probó.
- Sin cámara también se puede: el escáner deja escribir el número del código, y ahí también escribe un **lector de códigos USB o Bluetooth** conectado al iPad.

### 2.5 Cuando la app se actualiza

La app se actualiza sola cuando administración publica cambios: no hay que reinstalarla.
Si una pantalla se ve rara después de una actualización, cierre la app (deslice hacia arriba desde el borde de abajo y quítela) y ábrala otra vez desde el ícono.

### 2.6 Problemas al instalar

| Qué pasa | Qué hacer |
|---|---|
| No aparece **Agregar a inicio** | Revise que esté en **Safari** y no dentro de otra app (WhatsApp, correo). Copie la dirección y ábrala en Safari |
| Sale **Sin conexión**: «Este equipo no tiene internet. Nada de lo que registre se guarda sin conexión…» | Conecte el iPad al wifi y toque **Reintentar** |
| El ícono abre Safari con la barra de direcciones | Bórrelo de la pantalla de inicio y vuelva a hacer los pasos de 2.2 desde Safari |
| La cámara no abre | Dé el permiso (2.4). Si sigue, use **Elegir archivo** en Recibir o escriba el código a mano |

---

## 3. Primer ingreso y uso diario en el iPad

### 3.1 Cómo entrar

1. Toque el ícono **SGI Di Égida**. Aparece la pantalla **SGI Di Égida** con los campos **Usuario** y **Contraseña** y el texto «Cada persona entra con su usuario: lo que registra queda a su nombre.».
2. Escriba su usuario corto (por ejemplo `frank.motato`), no un correo.
3. Toque **Entrar**.
4. Si administración le creó la cuenta, la app lo lleva primero a **Mi cuenta** («Entró con una contraseña temporal. Antes de seguir, póngale una suya: lo que registre queda a su nombre.»):
   - **Contraseña temporal (la que le dio administración)**
   - **Contraseña nueva** (mínimo 8 caracteres; solo usted la conoce)
   - **Repita la contraseña nueva**
   - Botón **Cambiar contraseña**

Mensajes posibles al entrar:

- «Escriba su usuario y su contraseña.»
- «Usuario o contraseña incorrectos.»
- «No hay conexión con el servidor. Revise la red e inténtelo otra vez.»
- «Su usuario no tiene un perfil activo. Pídale a administración que lo active.»
- «La sesión se cerró por inactividad. Entre de nuevo: lo que tenía a medias sigue guardado en este equipo.»

¿Olvidó la contraseña? Pídale a administración que le dé una temporal desde la pantalla **Usuarios**.

### 3.2 Un iPad para varias personas

El iPad de barra o de cocina lo usa todo el turno. Para que cada registro quede a nombre de quien lo hizo:

- **Cada persona entra con su propio usuario.** Nunca registre con la sesión de otra persona.
- **Al terminar, salga:** toque su nombre arriba a la derecha (**Mi cuenta**) → **Salir de la app**.
- **Si se le olvida, la app sale sola** tras **15 minutos** sin tocarla. Un minuto antes avisa: «Sin uso: la sesión se cierra en N s. Toque la pantalla para seguir.».
- **Lo que quedó a medias no se pierde:** los borradores de conteos, recepciones y pérdidas siguen guardados en el iPad. Un conteo además queda guardado en la app y se puede seguir desde otro equipo (vea 6).

**Cómo crea usuarios administración:** **Usuarios** → campos **Nombre completo**, **Usuario** (minúsculas, sin espacios: `frank.motato`), **Rol**, **Contraseña inicial** (mínimo 8 caracteres) y las áreas (**Bar** / **Cocina**) → botón **Crear usuario**.
Mensajes: «El usuario va en minúsculas, de 3 a 30 letras, números, punto o guion (ej.: frank.motato).», «Falta el nombre completo.», «La contraseña debe tener al menos 8 caracteres.», «Elija un rol.», «El usuario «…» ya existe.».

### 3.3 Roles y qué puede hacer cada uno

| Rol (como sale en la app) | Área | Registra (recibir, producir, trasladar, pérdidas, contar) | Conteo inicial | Anular documentos | Ve precios y costos |
|---|---|---|---|---|---|
| Jefe de barra | Bar | Sí | Sí (bar) | Sí (bar) | No |
| Auxiliar de barra | Bar | Sí | No | No | No |
| Chef | Cocina | Sí | Sí (cocina) | Sí (cocina) | No |
| Sous chef | Cocina | Sí | No | No | No |
| Auxiliar de cocina | Cocina | Sí | No | No | No |
| Asesor de servicio | — | No | No | No | No |
| Administración | Bar y cocina | Sí | Sí | Sí | Sí |
| Auditoría (solo lectura) | — | No | No | No | No |

- Cada persona solo cuenta en las zonas de **su área**.
- Jefe de barra, chef, sous chef y administración también validan productos provisionales y editan el catálogo de su área.
- Jefe de barra, chef y administración crean y cambian fichas técnicas.
- ⚠️ POR CONFIRMAR: el menú del **Asesor de servicio** solo incluye **Inicio**; no se encontró en el código una pantalla pensada para ese rol.

### 3.4 Cómo se ve la app en el iPad

**iPad horizontal** (acostado):
- A la izquierda queda el **menú lateral** con todas las pantallas de su rol, agrupadas en **Operación**, **Gestión**, **Catálogo** y **Administración**.
- Abajo del menú está **Plegar menú** («), que lo deja solo con íconos para ganar espacio; con » vuelve a mostrar los nombres.

**iPad vertical** (parado):
- Abajo queda una **barra** con **Inicio**, tres pantallas de uso diario y **Más** (abre **Más pantallas** con el resto).
  - Barra y cocina: **Recibir**, **Producir**, **Contar**.
  - Administración: **Consulta**, **Alertas**, **Carta**.
  - Auditoría: **Historial**, **Existencias**, **Registro**.
- Barra y cocina ven además el botón redondo **Registrar** abajo a la derecha. Abre **¿Qué va a registrar?** con **Recibir**, **Producir**, **Reportar pérdida** y **Trasladar**. Se esconde en las pantallas que ya tienen su barra para guardar.

**En las dos posiciones:**
- Arriba a la derecha está su nombre con el rol (abre **Mi cuenta**) y el botón para cambiar entre **tema claro** y **tema oscuro**.
- Para barra la app arranca en tema oscuro. En **Mi cuenta → Tema** se elige **Claro**, **Oscuro** o **Automático** («Se guarda en este equipo. «Automático» sigue al celular o iPad; en la barra conviene «Oscuro».»).

> Para contar o recibir, el iPad **vertical** deja el botón **Registrar** a la mano. Para revisar listas largas (Aprobar conteos, Existencias, Consulta), el **horizontal** muestra más columnas.


---

## 4. Recorrido por la app

| Pantalla (menú) | Para qué sirve (texto de la app) | Quién la ve | Acción principal |
|---|---|---|---|
| **Recibir** | Mercancía de proveedores, con foto de la factura | Barra y cocina (operación) y administración | Registrar lo que llega del proveedor |
| **Producción** | Fichas técnicas, producir lotes y su trazabilidad | Barra y cocina y administración | Producir un lote según su ficha |
| **Trasladar** | Mover mercancía entre zonas: bodega → barra | Barra y cocina y administración | Registrar un traslado |
| **Reportar pérdida** | Lo que se dañó o venció, cortesías y mal hechos | Barra y cocina y administración | Registrar una baja |
| **Contar** | Conteo por zona (y el conteo inicial) | Barra y cocina y administración | Contar una zona y enviarla a aprobación |
| **Aprobar conteos** | Diferencias de los conteos antes de aplicarlas al kardex | Administración | Aprobar, devolver o rechazar un conteo |
| **Historial** | Lo registrado, y anular lo que quedó mal | Todos menos servicio | Ver un documento y, si se puede, anularlo |
| **Existencias** | Qué hay en cada zona y cuánto vale | Todos menos servicio (el valor, solo administración) | Consultar saldos por zona |
| **Fichas técnicas** | Recetas de MPI, cócteles y platos | Todos menos servicio | Consultar o editar una ficha |
| **Pedido sugerido** | Lo que está en el mínimo, por proveedor, listo para mandar | Quien tiene área (no servicio) | Ver qué pedir |
| **Proveedores** | Dependencia, riesgos, repetidos y qué le compramos a cada uno | Administración | Revisar proveedores |
| **Carta y margen** | Costo de cada cóctel y plato contra su precio | Administración | Revisar márgenes |
| **Alertas** / **Mis alertas** | Lo que hay que revisar, a quién se asignó y cómo se resolvió / Lo que administración le pidió revisar | Administración / barra y cocina | Resolver alertas |
| **Consulta** | Ventas de Odoo, costo teórico, margen e ingeniería de menú | Administración | Cargar ventas y revisar el periodo |
| **Catálogo** | Buscar productos y validar los provisionales | Todos menos servicio | Buscar un producto |
| **Calidad del catálogo** | Verificar A/B, duplicados, unidades y clases en una bandeja | Administración, auditoría, jefe de barra, chef, sous chef | Revisar la bandeja |
| **Crear producto** | Alta provisional, con búsqueda de parecidos | Barra y cocina y administración | Crear un producto provisional |
| **¿Listo para arrancar?** | Lo que falta para operar con la app | Administración, auditoría, jefe de barra, chef, sous chef | Revisar el alistamiento |
| **Zonas** | Crear zonas y ordenar sus productos para el conteo | Administración | Crear una zona o cambiar su lista de productos |
| **Usuarios** | Crear usuarios y asignar roles | Administración | Crear un usuario |
| **IA de facturas** | Revisar la clave de Anthropic y el crédito | Administración | Revisar la clave |
| **Registro** | Quién hizo qué, y los errores de la app | Administración y auditoría | Revisar la bitácora |
| **Mi cuenta** (su nombre, arriba) | Tema, contraseña, PIN y salir | Todos | Cambiar contraseña o salir |

---

## 5. Antes del primer conteo (alistamiento)

Lo que el código exige para poder contar:

- [ ] **Usuarios creados** con su rol y su área (**Bar** o **Cocina**). Sin área, la persona no ve **Contar**.
- [ ] **Al menos un jefe o administración** en cada área: el **conteo inicial** solo lo pueden hacer administración, el jefe de barra (bar) o el chef (cocina).
- [ ] **Zonas creadas y activas.** La instalación ya trae:
  - Bar: **Bodega de bar**, **Barra** y las zonas de la sectorización de la barra (congeladores, neveras, steward, exhibidor colgante, mesón de mármol).
  - Cocina: las zonas de la hoja de inventario de cocina (por ejemplo **Alacena**, **Bodega 1**, **Base chef n1**).
  - Administración crea, renombra y desactiva zonas en **Zonas** → **Crear una zona** (nombre y área). El código se arma solo con las iniciales (Nevera de vinos → `BAR_NDV`). Una zona con existencias no se desactiva: «La zona tiene existencias (N producto(s)): trasládelas antes de desactivarla.».
- [ ] **Productos asignados a cada zona**, en el orden físico del recorrido. Ese orden es el de la hoja de conteo.
  - Se hace en **Zonas** → la zona → **Agregar productos**, con **↑ ↓** para ordenar y **✕** para quitar → **Guardar lista**.
  - La hoja trae lo asignado y lo que tenga saldo en la zona. Si una zona no tiene productos asignados, la hoja trae solo lo que tiene saldo; quien cuenta puede agregar lo que falte con **¿Falta un producto en la lista?**.
- [ ] **Productos activos en el catálogo**, con unidad base (**g**, **ml** o **und**) y presentación. Los provisionales se pueden contar, pero conviene validarlos antes del conteo inicial.
- [ ] **Contenido de cada presentación** (por ejemplo, botella de 750 ml). Con él se cuentan **unidades cerradas**. Si nadie lo ha verificado, la app pide confirmarlo al guardar.
- [ ] **Tara de las botellas** (peso de la botella vacía) para contar la botella abierta pesándola. Se puede registrar desde la misma hoja de conteo.
- [ ] Revise **¿Listo para arrancar?**. Muestra, por área: **Usuarios del equipo**, **Conteo inicial por zona**, **Insumos sin costo de partida**, **Botellas sin peso de tara**, **Productos provisionales sin validar**, **Posibles duplicados por revisar**, **Fichas de producción**, **Proveedores** e **Insumos sin régimen de conservación**.
- [ ] Una **balanza en gramos** si va a pesar botellas abiertas. ⚠️ POR CONFIRMAR: el código pide pesos en gramos, pero no dice qué balanza usar.

---

## 6. Su primer conteo, paso a paso

Hay dos tipos de conteo:

- **Conteo inicial**: abre el kardex de los productos que todavía no tienen movimientos. Lo hacen administración o el jefe del área. Es el punto de partida.
- **Conteo normal**: compara lo que usted cuenta con lo que dice el kardex. La diferencia queda como **ajuste** cuando administración aprueba el conteo.

**Tres reglas que conviene saber:**

- **La zona se bloquea mientras se cuenta.** Desde que escribe el primer número, nadie puede recibir, trasladar, producir, reportar pérdidas ni anular en esa zona hasta que usted envíe o cancele el conteo. El bloqueo se suelta solo a las **6 horas** sin cambios.
- **Lo contado se guarda en la app.** Si el iPad se queda sin batería o cambia de iPad, entra a la misma zona desde otro equipo y sigue donde iba.
- **El conteo espera la aprobación de administración.** Al enviarlo, el kardex no cambia hasta que administración lo apruebe. El conteo que hace administración se aplica de una vez.

### 6.1 Pasos

1. En el menú, toque **Contar**.
   - Arriba dice «Hoy toca contar **N** producto(s).» o «Hoy no toca contar ninguno.».
   - Las zonas salen ordenadas: primero las **Devuelto**, luego la que usted está contando (**Siga contando**), las que tienen **Toca hoy: N** y las que llevan más tiempo sin contarse. Cada zona muestra **Último: fecha** o **Sin contar todavía**.
   - Una zona que cuenta otra persona dice **Bloqueada** («la cuenta … desde las …»). Una que espera aprobación dice **Por aprobar**.
   - Frecuencia (**¿Cómo funciona el conteo?**): clase A cada semana, B cada 15 días y C cada mes.
2. Toque la **zona** que va a recorrer. Se abre la hoja con los productos en el orden del recorrido.
   - Si la está contando otra persona: «Esta zona la está contando … desde las …». Puede **Tomar el conteo** (sigue con lo que esa persona lleva) o volver. El jefe del área y administración también pueden **Liberar la zona** (lo contado se descarta).
   - Si tiene un conteo esperando aprobación: «Esta zona tiene un conteo esperando aprobación: PEN-…». No se puede volver a contar hasta que administración lo resuelva.
   - Si administración la devolvió: «Administración devolvió el conteo … para recontar. Motivo: «…».». Lo que se había contado ya está en la hoja.
3. Solo jefe o administración, si hay productos sin kardex: elija **Conteo inicial (N)** o **Conteo normal (N)**.
4. Si hay productos que toca contar hoy, la casilla **Solo los que toca contar hoy (N)** viene marcada. Desmárquela si quiere ver toda la zona.
5. Para cada producto escriba lo que ve:
   - **Cerradas (botella de 750 ml)**: unidades sin abrir. Aparece cuando la presentación tiene un contenido fijo.
   - **Abierto / suelto (ml)** o **Cantidad (g / ml / und)**: lo suelto, en la **unidad base** del producto.
   - **Botella abierta: peso (g)**: aparece si la botella tiene tara registrada. Ponga la botella abierta en la balanza y escriba el peso. La app calcula los ml.
   - **No hay**: toque este botón si el producto no está. Queda **✓ No hay** («Marcado: no hay ninguno (queda en 0).»). Para quitarlo, toque otra vez o **Deshacer**.
   - Debajo verá el total calculado, por ejemplo «= 2.250 ml».
   - ¿Un producto que está en la zona no sale en la lista? Abra **¿Falta un producto en la lista?**, búsquelo y tóquelo: queda marcado «agregado a mano» solo para este conteo.
6. Atajos opcionales:
   - **Escanear**: cada código de barras leído suma **una cerrada**. Si el código es nuevo, la app pregunta «¿qué producto es?» y lo recuerda en adelante.
   - **Voz**: diga el producto y la cantidad, por ejemplo «ginebra tres botellas», «limón 1500», «ron pesa 820». Después de cada dictado aparece **Deshacer**. El botón solo aparece si el navegador tiene reconocimiento de voz. ⚠️ POR CONFIRMAR en el iPad: el código lo da por hecho en Chrome de Android y PC; Safari del iPad lo trae, pero no se probó en la app instalada.
   - **Buscar en esta zona…** y la casilla **Solo sin contar** para encontrar lo que falta.
7. Abajo verá el avance: «**N** de M contados» y el botón **Ver los N que faltan**. Debajo dice «Guardado en la app a las …» o, si se cayó la red, «Sin conexión con la app: lo contado está guardado solo en este equipo.».
8. Toque **Revisar y enviar (N)**. Aparece **Revise antes de enviar** con:
   - cuántos contó de los que tiene la lista;
   - los marcados «No hay» (quedan en 0) y los agregados a mano;
   - los que quedan **sin contar** («no cambian») y el botón **Ver cuáles**;
   - **Observaciones** (opcional).
9. Toque **Enviar a aprobación** (administración ve **Guardar y aplicar**) o **Seguir contando** para volver.
10. Si todo está bien, aparece **Conteo enviado a aprobación: PEN-…**: «Administración lo revisa: las diferencias se aplican al kardex cuando lo apruebe. La zona ya quedó libre para recibir y trasladar.». Si es administración: **Conteo guardado: CON-…**.

> **Lo que no cuente no cambia.** Puede contar una zona por partes. Lo que va escribiendo se guarda en la app y en el equipo aunque cierre la app o se bloquee el iPad, hasta que lo envíe.
>
> **Cambiar entre conteo inicial y normal no borra nada:** la app avisa «Lleva N producto(s) en el conteo …. No se pierden: quedan guardados y los encuentra al volver.».

### 6.2 Si la botella abierta no tiene tara

Debajo del producto aparece **⚖ Registrar la tara para poder pesar la abierta**:

1. Elija **Llena y sellada** (pese una botella cerrada, con tapa; la app le resta el contenido) o **Vacía** (pese la botella vacía, con su tapa y su pico vertedor si lo usa).
2. Escriba **Peso (g)** y toque **Guardar tara**.
3. Aparece el campo **Botella abierta: peso (g)**.

Mensajes de la tara:

- «Escriba el peso en gramos.» / «Escriba el peso en gramos (entre 1 y 6.000).»
- «… ya tiene tara (… g): solo el jefe del área la cambia.»
- «Esta presentación no tiene un contenido fijo: pesa la botella vacía.» (elija **Vacía**)
- «… se cuenta en g: no se pesa.»

### 6.3 Validaciones y qué significa cada mensaje

> Los mensajes de error ya no muestran códigos técnicos como «F6 · Línea 3»: dicen el nombre del producto y el problema.

| Mensaje | Qué significa | Qué hacer |
|---|---|---|
| **Recuente N producto(s)** (marcados en rojo, con «Recuéntelo · el primer conteo quedó guardado») | Lo que contó se aparta más del **20 %** de lo esperado. La app no le dice cuánto esperaba, para que el segundo conteo también sea a ciegas. Su primer número no se perdió: queda guardado aparte | Cuente otra vez esos productos con calma, escríbalos y envíe. Lo que salga en el segundo conteo es lo que queda |
| «Esta zona la está contando …» | Otra persona tiene abierto el conteo de la zona | **Tomar el conteo**, o pedirle que lo envíe |
| «Esta zona ya tiene un conteo esperando aprobación (PEN-…)…» | Ya se envió un conteo de esa zona y administración no lo ha resuelto | Esperar a que lo apruebe o lo devuelva |
| «Revise los números de: …» | Escribió algo que no es número o un número negativo (sale al tocar **Revisar y enviar**) | Corrija la casilla de ese producto |
| **Revise antes de guardar. Todavía no se guardó nada:** «…es más de 3 veces lo habitual…» | La cantidad es mucho mayor que lo normal para ese producto | Revise la cantidad y la unidad. Si está bien, marque **Revisé: la cantidad está bien** y vuelva a enviar |
| **Revise antes de guardar…** «…se calculó con «…» = 750 ml por unidad, y ese contenido no está verificado…» | Contó cerradas y nadie ha confirmado cuánto trae cada unidad (la etiqueta **contenido sin verificar** lo avisa en la hoja) | Mire la etiqueta del producto. Si es correcto, marque **Revisé: el contenido está bien** y vuelva a enviar |
| «Ginebra …: pesa menos que la botella vacía (… g).» | El peso escrito es menor que la tara | Vuelva a pesar la botella |
| «…: no tiene tara registrada; no se puede convertir el peso.» | Escribió peso pero el producto no tiene tara | Registre la tara (6.2) o cuente en ml |
| «…: falta la densidad para pasar gramos a ml.» | Falta la densidad del licor | Avise al jefe del área |
| «…: ya tiene kardex; su diferencia va en un conteo normal.» | Intentó un conteo inicial de un producto que ya tiene movimientos | Use **Conteo normal** |
| «La fecha es futura (…).» | La fecha del equipo está adelantada | En el iPad: **Ajustes → General → Fecha y hora** → **Ajustar automáticamente** |
| «El conteo inicial lo registra Administración o el jefe del área.» | Su rol no puede hacer el conteo inicial | Pídale al jefe del área |
| «Sin permiso para contar en ….» | La zona no es de su área | Cuente solo en su área |
| «Esta zona todavía no tiene conteo inicial: ningún producto tiene kardex. Lo hace el jefe del área o administración…» | Nadie ha hecho el conteo inicial de esa zona | Pídale al jefe que lo haga primero |
| «… producto(s) entraron sin costo de referencia: su primera compra fijará el promedio.» (aviso, sí guardó) | En el conteo inicial hubo productos sin costo | Nada; se valorizan con la primera compra |
| «Este envío ya se está procesando. Espere un momento.» | Tocó **Enviar** dos veces o la red está lenta | Espere; la app no registra dos veces |

### 6.4 Cómo corregir antes de enviar

- Borre o cambie el número en la casilla del producto.
- Si marcó **No hay** por error, toque **Deshacer** (o el botón otra vez).
- Después de un dictado o un escaneo, toque **Deshacer**.
- Para empezar la zona desde cero: **Empezar de nuevo** → «¿Borrar todo lo que ha contado en esta zona? También se quitan los productos marcados para recontar y los que agregó a mano.» → **Borrar**. Si no queda nada contado, la zona se desbloquea.

### 6.5 Qué pasa después de enviar: la aprobación

1. El conteo queda **por aprobar** (código `PEN-<zona>-<fecha>`). El kardex todavía no cambia y la zona queda libre para recibir y trasladar.
2. Administración lo ve en **Aprobar conteos** (y en **Contar**: «N conteo(s) esperan su aprobación.»). Por cada producto ve **Contado**, **Kardex** (lo que decía el kardex cuando se envió), **Diferencia** y **Valor**, más sobrante, faltante y neto.
3. Administración decide:
   - **Aprobar y aplicar**: cada diferencia queda como **ajuste** en el kardex de esa zona (conteo inicial: cada producto abre su kardex con un **saldo inicial**). Nace el conteo `CON-<zona>-<fecha>` o `INI-<zona>-<fecha>`. Lo recibido o trasladado después de enviar se respeta: solo se aplica la diferencia contada.
   - **Devolver para recontar** (con motivo de 15 caracteres o más): la zona sale como **Devuelto** y, al abrirla, la hoja trae lo que se había contado y el motivo.
   - **Rechazar** (con motivo): el conteo se descarta y la zona se puede volver a contar.
4. El conteo aprobado queda en **Historial → Conteos** y los saldos nuevos en **Existencias**.
5. **Si un conteo aprobado quedó mal:** solo administración o el jefe del área pueden **Anular conteo** desde **Historial**:
   - Escriba **¿Por qué se anula?** (mínimo 15 caracteres).
   - Confirme el aviso: «sus movimientos se reversan en el kardex. Queda en el historial y no se puede deshacer.».
   - Si usted no puede anular, la app dice: «Si hay un error, pídale al jefe del área o a administración que lo anule desde aquí.».

---

## 7. Buenas prácticas para que el conteo salga bien

1. **Cuente por zonas, en el orden físico.** La hoja ya viene en el orden del recorrido de cada zona. Recórrala de arriba abajo sin saltar.
2. **Reciba y traslade antes de empezar a contar.** Mientras cuenta, la app bloquea la zona: si llega un proveedor, tendrá que esperar a que usted envíe el conteo. Envíe en cuanto termine para soltar la zona.
3. **Respete la unidad del sistema.** Cada casilla dice su unidad: **Cerradas** en unidades completas y **Abierto / suelto** en g, ml o und. No escriba botellas en la casilla de ml.
4. **Pese las botellas abiertas** en vez de calcular a ojo, cuando tengan tara.
5. **Doble conteo en productos de alto valor.** La app ya obliga a recontar cuando la diferencia pasa del 20 %. Para licores y productos clase A, conviene que una segunda persona cuente antes de guardar.
6. **Lea el resumen antes de enviar.** En **Revise antes de enviar** mire cuántos quedan sin contar y los marcados «No hay»; use **Ver cuáles** para no dejar productos por fuera sin querer.
7. **Use No hay** cuando el producto no esté, en vez de dejarlo en blanco. En blanco significa «no lo conté» y el saldo no cambia.
8. **Termine en la misma jornada.** Lo contado se guarda en la app, pero la zona queda bloqueada hasta que envíe (o hasta 6 horas sin cambios).
9. **Cargue el iPad y revise el wifi de la zona antes de empezar.** Sin internet la app no envía; en bodegas o cuartos fríos donde la señal es débil, cuente y envíe donde vuelva la red: lo contado sigue guardado en el iPad.10. **Salga al terminar** (**Mi cuenta → Salir de la app**), para que la siguiente persona no registre a su nombre.

---

## 8. Preguntas frecuentes y solución de problemas

**No veo «Contar» en el menú.**
Su rol o su área no permiten registrar. Asesor de servicio y Auditoría no cuentan. Pídale a administración que revise su rol y su área en **Usuarios**.

**Entro a una zona y dice que no tiene conteo inicial.**
«Esta zona todavía no tiene conteo inicial…». El jefe del área o administración deben hacer primero el **Conteo inicial** de esa zona.

**Falta un producto en la hoja.**
Abra **¿Falta un producto en la lista?** y agréguelo para este conteo. Para que salga siempre, administración lo asigna en **Zonas**.

**Quiero recibir o trasladar y dice «La zona «…» se está contando (…, desde las …)…».**
Alguien tiene abierto el conteo de esa zona. Espere a que lo envíe. Si quedó abierto por olvido, el jefe del área o administración lo liberan desde **Contar** → la zona → **Liberar la zona**. Se suelta solo a las 6 horas sin cambios.

**Empecé a contar en un iPad y sigo en otro.**
Entre a la misma zona: lo contado está guardado en la app. Si otra persona empezó el conteo, toque **Tomar el conteo**.

**Envié el conteo pero las existencias no cambiaron.**
Es normal: el conteo espera la aprobación de administración. La zona aparece como **Por aprobar**.

**Mi conteo salió como «Devuelto».**
Administración pidió recontar. Abra la zona: verá el motivo y lo que había contado. Corrija y vuelva a enviar.

**Me pide recontar y no me dice cuánto debería haber.**
Es a propósito: el segundo conteo debe ser a ciegas. Su primer número no se borró: quedó guardado aparte y administración lo ve. Cuente otra vez y envíe. Lo que salga en el segundo conteo es lo que queda.

**El botón «Voz» no aparece.**
Ese iPad no tiene reconocimiento de voz disponible para la app (⚠️ POR CONFIRMAR en el iPad; el código lo da por hecho en Chrome de Android y PC). Cuente escribiendo o con **Escanear**. Si sale «El navegador no dejó usar el micrófono.», dé el permiso en **Ajustes → Safari → Micrófono**.
Otros mensajes de voz: «No entendí la cantidad en «…».», «No entendí qué producto en «…».», «No encontré «…» en esta zona.».

**Escaneé y dice «… no se cuenta en esta zona.».**
Ese producto es de otra área o ya tiene kardex (en un conteo inicial). Cuéntelo donde corresponde. Si es de esta área, el escáner lo agrega solo a la hoja.

**Escaneé un producto que se cuenta suelto.**
«…: se cuenta en g; escriba la cantidad.» El escáner solo suma unidades cerradas; escriba la cantidad a mano.

**Se cerró la sesión mientras contaba.**
Pasa tras 15 minutos sin uso. Entre de nuevo: lo contado sigue guardado en la app y en ese iPad.

**Sale «Sin conexión».**
«Nada de lo que registre se guarda sin conexión.» Espere a que vuelva la red y toque **Reintentar**. Lo que lleva contado sigue en el iPad.

**Un conteo aprobado tenía un error.**
Pídale al jefe del área o a administración que lo anule desde **Historial**, con un motivo de al menos 15 caracteres. Después se cuenta otra vez.
Si ya estaba anulado sale «F2 · Ya estaba anulado.». Si al anular sale «El saldo de un producto en … quedó negativo…», revise el siguiente conteo.

**Ya hay tara pero está mal.**
«… ya tiene tara (… g): solo el jefe del área la cambia.» Pídaselo al jefe de barra o a administración.

---

---

## 9. Hoja rápida · Conteo de inventario

> Imprimir y pegar en barra y cocina.

**ANTES:** reciba y traslade lo pendiente. Al empezar a contar, la zona se bloquea.

1. **Contar** → toque la **zona** (primero **Devuelto** y **Toca hoy**).
2. Recorra la zona **en el orden de la hoja**, de arriba abajo.
3. Por producto: **Cerradas** (unidades sin abrir) + **Abierto / suelto** (en g, ml o und) o el **peso** de la botella abierta.
4. Si no hay: toque **No hay**. En blanco = no se contó. ¿Falta un producto? **¿Falta un producto en la lista?**
5. Atajos: **Escanear** (cada código suma una cerrada) o **Voz** («ginebra tres botellas»).
6. **Revisar y enviar** → lea el resumen → **Enviar a aprobación**.
7. ¿Salió **Recuente** en rojo? Cuente otra vez esos productos (el primer número quedó guardado) y envíe. ¿Salió **Revise antes de guardar**? Revise, marque **Revisé…** y envíe.
8. Administración aprueba, devuelve o rechaza. Si sale **Devuelto**, abra la zona y corrija.

**Listo cuando ve:** «Conteo enviado a aprobación: PEN-…».
**¿Cambió de iPad?** Abra la misma zona: lo contado sigue ahí.
**Al terminar:** su nombre arriba a la derecha → **Salir de la app**.

---

## Anexo A. Instalación del servidor (para quien administra)

> Esta parte es la única con términos técnicos y se hace una sola vez, desde un computador. El paso a paso completo también está en `INSTALAR.md`.

### A.1 Requisitos previos

- Una cuenta en **Supabase** (base de datos y usuarios). Región sugerida en el repo: **South America (São Paulo)**.
- **Node.js** y **npm** instalados en el computador. ⚠️ POR CONFIRMAR: el repo no fija una versión de Node (no hay `engines` ni `.nvmrc`). La app usa Next.js 16, que pide una versión reciente de Node.
- **Git** y acceso al repositorio en GitHub (para publicar).
- Una cuenta en **Vercel** para publicar la app y usarla en celulares e iPad.
- Opcional: una clave de la API de Anthropic, que se usa para leer la foto de la factura en **Recibir**.

### A.2 Pasos

**Paso 1. Crear el proyecto en Supabase**

1. En supabase.com, entre a **New project**.
2. En **Authentication → Sign In / Providers → Email**:
   - apague **Allow new users to sign up**, porque solo administración crea usuarios;
   - apague **Confirm email**, porque los usuarios no tienen correo real.

**Paso 2. Llenar las variables de entorno**

Copie `web/.env.example` a `web/.env.local` y llénelo (vea la tabla de 2.3).

**Paso 3. Instalar la base de datos** (desde la carpeta raíz del proyecto)

```powershell
npm install
```

```powershell
npm run bd:instalar
```

Si solo quiere ver qué falta aplicar, sin cambiar nada:

```powershell
npm run bd:instalar -- --ver
```

**Paso 4. Crear el primer administrador**

```powershell
npm --prefix web install
```

```powershell
npm --prefix web run crear-usuario -- anthony "Nombre Completo" admin
```

La contraseña se pide en la terminal (mínimo 8 caracteres). Si corre `npm --prefix web run crear-usuario` sin datos, el script pregunta usuario, nombre, rol y contraseña uno por uno. El resto del equipo se crea desde la app, en **Usuarios**.

Roles que acepta el script: `admin`, `jefe_bar`, `aux_bar`, `chef`, `sous_chef`, `aux_cocina`, `servicio`, `auditor`.

**Paso 5. Probar en el computador**

```powershell
npm --prefix web run dev
```

Abra http://localhost:3000.

**Paso 6. Publicar (para usarla en celulares y iPad)**

1. En Vercel: **Add New → Project** e importe el repositorio.
2. En **Root Directory** elija la carpeta `web`.
3. En **Environment Variables** pegue las variables de `web/.env.produccion`. Ahí **no** va `DATABASE_URL`.
4. **Deploy**.
5. En Supabase, en **Authentication → URL Configuration → Site URL**, pegue la dirección que le dio Vercel.

Cada `git push` a `main` vuelve a publicar la app.

**Instalarla en el iPad:** vea la sección 2 de esta guía. En Android: Chrome → menú → **Instalar app**.

### A.3 Variables de entorno

Archivo: `web/.env.local`. Nunca se sube a GitHub. Los valores de abajo son de ejemplo.

| Variable | ¿Obligatoria? | Para qué | Ejemplo |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Sí | Dirección del proyecto Supabase | `https://xxxxxxxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sí | Clave pública (`anon`) de Supabase | `eyJ...` |
| `SUPABASE_SERVICE_ROLE_KEY` | Sí | Crear usuarios (pantalla **Usuarios** y `crear-usuario`). Solo servidor | `eyJ...` |
| `DATABASE_URL` | Solo para instalar la base | La usa `npm run bd:instalar`. Lleva la contraseña de la base: **nunca** va a Vercel | `postgresql://postgres.xxxxxxxx:CONTRASEÑA@aws-0-sa-east-1.pooler.supabase.com:5432/postgres` |
| `NEXT_PUBLIC_DOMINIO_USUARIOS` | No (por defecto `usuarios.diegida.local`) | Dominio interno: el usuario `frank.motato` entra como `frank.motato@<dominio>` | `usuarios.diegida.local` |
| `ANTHROPIC_API_KEY` | No | Leer la foto de la factura en **Recibir**. Sin ella, las líneas se digitan a mano | `sk-ant-...` |

### A.4 Cómo saber que quedó bien instalada

- Al final de `npm run bd:instalar` sale: `✔ Base al día: N genéricos · N productos (N provisionales) · N pares por revisar en la app.`
- Si la vuelve a correr y no hay nada pendiente, sale: `✔ La base está al día.`
- `crear-usuario` termina con: `✔ <usuario> (<rol>) creado. Entra con el usuario «<usuario>».`
- Entre a la app con ese usuario: debe ver **Inicio** y el menú de su rol.
- Con el administrador, abra **¿Listo para arrancar?**: muestra qué falta para operar (vea la sección 5).

### A.5 Errores frecuentes al instalar

| Mensaje | Qué pasa | Qué hacer |
|---|---|---|
| `Falta DATABASE_URL (en web/.env.local o en el entorno)…` | No está la cadena de conexión | Copie la de Supabase → **Connect** → **Session pooler** en `web/.env.local` |
| `✘ La base ya tiene tablas del SGI pero no registro de versiones…` | Se aplicaron migraciones a mano | Revise a mano qué migraciones tiene la base antes de seguir |
| `→ archivo.sql … FALLÓ` y `No se aplicó nada de este archivo; lo anterior quedó aplicado.` | Un archivo falló | Corrija la causa que muestra el mensaje y vuelva a correr `npm run bd:instalar`: retoma donde iba |
| `⚠ archivo.sql cambió después de aplicarla…` | Se editó una migración ya aplicada | No edite migraciones aplicadas; cree una nueva |
| `⚠ Falta supabase/datos/archivo.sql…` | Falta un archivo de datos | Genérelo con el script `npm run migracion:…` que corresponda |
| `Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en web/.env.local.` | `crear-usuario` no encuentra las claves | Llene esas dos variables |
| `La contraseña es muy corta: mínimo 8 caracteres.` | Contraseña inicial corta | Use 8 caracteres o más |

