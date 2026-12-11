import React, { useContext, useState, useRef, useEffect } from 'react';
import { flushSync } from 'react-dom';
import Title from '../title';
import FindProducts from '@/app/components/productivity/sales/find-products';
import TableDescription from './table-description';
import { FaExchangeAlt } from 'react-icons/fa';
import { FaBoxesPacking } from 'react-icons/fa6';
import { IoSaveSharp } from 'react-icons/io5';
import { PiReceiptFill, PiStickerFill } from 'react-icons/pi';
import { FiLock } from 'react-icons/fi';
import EditRegister from './edit-register';
import MigrateModal from './migrate-modal';
import Labels, { ThermalLabels } from './labels';
import { useReactToPrint } from 'react-to-print';
import { buildApiUrl } from '@/app/lib/refautomex-api';
import { AuthContext } from '@/app/lib/auth-tracker';
import { perfilDeCategoria, puedeEditar } from '@/app/lib/permisos-menu';
import { usePermisosMenu } from '@/app/lib/use-permisos-menu';
import { useTranslation } from '@/app/lib/text/text-provider';
import { UNASSIGNED } from './locations';

// Sin texto es "por ubicar" ('0'), la misma marca que usan Asignacion de
// productos e Inventarios para lo que todavia no tiene lugar.
const normalizeLocation = (location) => String(location ?? '').trim().toUpperCase() || UNASSIGNED;

const hasLeadingZeroSuffix = (location = '') => {
    const parts = location.split('-');
    if (parts.length < 2) return false;
    const suffix = parts[1] || '';
    return suffix.length > 1 && suffix.startsWith('0');
};

export default function Warehouse() {
    const { t } = useTranslation();
    const { userData } = useContext(AuthContext);
    const userBranchId = userData?.idsucursal || null;
    // Editar, guardar y migrar matrices lo decide Permisos de perfil: con
    // solo lectura se buscan productos e imprimen rotulos y listas.
    const permisos = usePermisosMenu();
    const canEdit = puedeEditar(permisos, 'warehouse', perfilDeCategoria(userData?.categoria));
    const [items, setItems] = useState([]);
    const [hasChanges, setHasChanges] = useState(false);
    const [visibleTooltip, setVisibleTooltip] = useState({});
    const [prodOverview, setProdOverview] = useState(null);
    const [isEditing, setIsEditing] = useState(false);
    const [showModal, setShowModal] = useState(false);
    const [locationErrors, setLocationErrors] = useState({});
    const [saveStatus, setSaveStatus] = useState({ type: null, message: '' });
    const [isSaving, setIsSaving] = useState(false);
    const findProductsRef = useRef();
    const labelsRef = useRef(null);
    const thermalLabelsRef = useRef(null);
    const [isPrintingThermal, setIsPrintingThermal] = useState(false);

    // Configuración de la impresión
    const handlePrint = useReactToPrint({
        contentRef: labelsRef,
        onAfterPrint: () => {
            // Opcional: alguna acción después de imprimir
            console.log('Etiquetas impresas');
        }
    });

    // Rótulos para la impresora térmica: se desmontan al terminar (ThermalLabels
    // explica por qué no se quedan montados).
    const handleThermalPrint = useReactToPrint({
        contentRef: thermalLabelsRef,
        onAfterPrint: () => setIsPrintingThermal(false),
        onPrintError: () => setIsPrintingThermal(false),
    });

    const handleMouseEnter = (id) => {
        setVisibleTooltip(prev => ({ ...prev, [id]: true }));
    };

    const handleMouseLeave = (id) => {
        setVisibleTooltip(prev => ({ ...prev, [id]: false }));
    };

    const handleAddProduct = (product) => {
        setItems(prevItems => {
            const exists = prevItems.some(item => item.refaccion === product.refaccion);
            const normalizedProduct = {
                ...product,
                descripcion: product.descripcion ? String(product.descripcion).toUpperCase() : '',
                localizacion: product.localizacion ? String(product.localizacion).toUpperCase() : product.localizacion,
            };
            const updatedItems = exists
                ? prevItems.filter(item => item.refaccion !== product.refaccion)
                : [...prevItems, { ...normalizedProduct, localizacionOriginal: normalizeLocation(product.localizacion), modified: false }];
            setHasChanges(updatedItems.some(item => item.modified));
            return updatedItems;
        });
        setSaveStatus({ type: null, message: '' });
    };

    const handleRemoveProduct = (refaccion) => {
        setItems(prevItems => {
            const updatedItems = prevItems.filter(item => item.refaccion !== refaccion);
            setHasChanges(updatedItems.some(item => item.modified));
            return updatedItems;
        });
        setSaveStatus({ type: null, message: '' });
    };

    const handleUpdateProduct = (refaccion, changes) => {
        setItems(prevItems => {
            let didModify = false;
            const normalizedChanges = { ...changes };
            const updatedItems = prevItems.map(item => {
                if (item.refaccion !== refaccion) {
                    return item;
                }
                const nextItem = { ...item, ...normalizedChanges };
                const itemChanged = Object.keys(changes).some(
                    key => item[key] !== nextItem[key]
                );
                if (itemChanged) {
                    didModify = true;
                    return { ...nextItem, modified: true };
                }
                return item;
            });
            const hasModifiedItems = updatedItems.some(item => item.modified);
            setHasChanges(hasModifiedItems || didModify);
            return updatedItems;
        });
        setSaveStatus({ type: null, message: '' });
    };

    const handleMigrateLocation = () => {
        setShowModal(true);
    };

    useEffect(() => {
        if (!isEditing) {
            setSaveStatus({ type: null, message: '' });
            setLocationErrors({});
        }
    }, [isEditing]);

    const toggleModal = () => {
        setShowModal(!showModal);
    };

    const handleModalSubmit = async (migrationSelection) => {
        if (!migrationSelection?.source || !migrationSelection?.target) {
            return {
                ok: false,
                message: t('panel.warehouse.migrateIncomplete'),
            };
        }

        if (!userBranchId) {
            const message = t('panel.warehouse.noBranch');
            updateSaveStatus('error', message);
            return {
                ok: false,
                message,
            };
        }

        try {
            const response = await fetch(buildApiUrl('/patchMigrate'), {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    source: migrationSelection.source,
                    target: migrationSelection.target,
                    idsucursal: userBranchId
                }),
            });

            const data = await response.json().catch(() => ({}));
            // Las validaciones del servidor ('La matriz destino no está vacía.') llegan en `details`.
            const message = data?.message || data?.details || (response.ok ? t('panel.warehouse.migrateOk') : t('panel.warehouse.migrateFailed'));

            if (!response.ok) {
                updateSaveStatus('error', message);
                return {
                    ok: false,
                    message,
                };
            }

            updateSaveStatus('success', message);
            findProductsRef.current?.refreshProducts?.();

            return {
                ok: true,
                message,
            };
        } catch (error) {
            console.error('Error al migrar matrices:', error);
            const message = error?.message || t('panel.warehouse.migrateError');
            updateSaveStatus('error', message);
            return {
                ok: false,
                message,
            };
        }
    };

    const handleEditClick = (product) => {
        setProdOverview(product);
        setIsEditing(true);
    };

    const handleClearTable = () => {
        items.forEach(item => handleRemoveProduct(item.refaccion));
    };

    const validateLocation = async (item) => {
        let isValid = true;
        let errorMessage = '';

        try {
            if (hasLeadingZeroSuffix(item.localizacion || '')) {
                errorMessage =
                    t('panel.warehouse.indexZero');
                isValid = false;
                setLocationErrors(prev => ({
                    ...prev,
                    [item.refaccion]: errorMessage
                }));
                return { isValid, errorMessage };
            }

            const params = new URLSearchParams({
                localizacion: String(item.localizacion || '').toUpperCase(),
                idsucursal: item.idsucursal,
                num_parte: item.refaccion
            });
            const endpoint = `${buildApiUrl('/verifyLocation')}?${params.toString()}`;
            const response = await fetch(endpoint, {
                cache: 'no-store',
                headers: { Accept: 'application/json, text/plain, */*' },
            });

            if (!response.ok) {
                throw new Error(`Error ${response.status}: ${response.statusText}`);
            }

            const data = await response.json();
            if (data.exists) {
                errorMessage = data.message;
                isValid = false;
                setLocationErrors(prev => ({
                    ...prev,
                    [item.refaccion]: errorMessage
                }));
            } else {
                setLocationErrors(prev => {
                    const newErrors = { ...prev };
                    delete newErrors[item.refaccion];
                    return newErrors;
                });
            }
        } catch (error) {
            console.error('Error verificando localización:', error);
            errorMessage = t('panel.warehouse.locationCheckError');
            isValid = false;

            setLocationErrors(prev => ({
                ...prev,
                [item.refaccion]: errorMessage
            }));
        }
        return { isValid, errorMessage };
    };

    const validateAllLocations = async (itemsToValidate) => {
        let allValid = true;
        const validationResults = [];

        for (const item of itemsToValidate) {
            // Solo se revisa la ubicacion que cambio: por ubicar siempre se
            // puede, y la que ya tenia no es un conflicto nuevo (cambiar solo el
            // precio no debe pedir arreglar la ubicacion).
            const location = normalizeLocation(item.localizacion);
            if (location === UNASSIGNED || location === item.localizacionOriginal) {
                setLocationErrors(prev => {
                    const newErrors = { ...prev };
                    delete newErrors[item.refaccion];
                    return newErrors;
                });
                continue;
            }
            const result = await validateLocation({ ...item, localizacion: location });
            validationResults.push({
                refaccion: item.refaccion,
                ...result
            });

            if (!result.isValid) {
                allValid = false;
            }
        }

        return { allValid, validationResults };
    };

    const updateSaveStatus = (type, message) => setSaveStatus({ type, message });

    const handleSaveClick = () => {
        if (isSaving) {
            return;
        }
        if (!hasChanges) {
            updateSaveStatus('error', t('panel.warehouse.noChanges'));
            return;
        }
        handleSaveCompleteTable();
    };

    const handleSaveCompleteTable = async () => {
        if (items.length === 0) {
            updateSaveStatus('error', t('panel.warehouse.noProducts'));
            return;
        }
        setSaveStatus({ type: null, message: '' });

        const modifiedItems = items.filter(item => item.modified);
        if (modifiedItems.length === 0) {
            updateSaveStatus('error', t('panel.warehouse.noEdits'));
            return;
        }

        // Validar todas las localizaciones primero
        const { allValid, validationResults } = await validateAllLocations(modifiedItems);

        if (!allValid) {
            const errorMessages = validationResults
                .filter(result => !result.isValid)
                .map(result => `${result.refaccion}: ${result.errorMessage}`)
                .join(' | ');
            updateSaveStatus('error', errorMessages || t('panel.warehouse.locationValidateError'));
            return;
        }

        setIsSaving(true);

        let saveSuccessful = false;
        try {
            // Usamos Promise.all para enviar todas las peticiones en paralelo
            await Promise.all(modifiedItems.map(async (item) => {
                const params = {
                    refaccion: item.refaccion,
                    idsucursal: item.idsucursal,
                    existencia: item.existencia,
                    localizacion: normalizeLocation(item.localizacion),
                    descripcion: String(item.descripcion || '').toUpperCase(),
                    costo: item.costo,
                    precio: item.precio,
                    aiva: item.aIva
                };

                const response = await fetch(buildApiUrl('/patchTableProducts'), {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json, text/plain, */*',
                    },
                    body: JSON.stringify(params),
                });

                if (!response.ok) {
                    throw new Error(`Error actualizando el producto ${item.refaccion}`);
                }
            }));

            updateSaveStatus('success', t('panel.warehouse.saveOk'));
            findProductsRef.current?.refreshProducts?.();
            saveSuccessful = true;
        } catch (error) {
            console.error('Error actualizando registros:', error);
            updateSaveStatus('error', t('panel.warehouse.saveError'));
        } finally {
            if (saveSuccessful) {
                setItems(prevItems =>
                    prevItems.map(item => item.modified
                        ? { ...item, localizacionOriginal: normalizeLocation(item.localizacion), modified: false }
                        : item)
                );
                setHasChanges(false);
            }
            setIsSaving(false);
        }
    };

    const handleLabelsStickerPrint = () => {
        if (items.length === 0) {
            alert(t('panel.warehouse.noLabels'));
            return;
        }
        // Por si una impresión térmica quedó abierta: su @page achicaría la hoja.
        flushSync(() => setIsPrintingThermal(false));
        handlePrint();
    };

    const handleThermalLabelsPrint = () => {
        if (items.length === 0) {
            alert(t('panel.warehouse.noLabels'));
            return;
        }
        // Montar ya, para que react-to-print encuentre el contenido.
        flushSync(() => setIsPrintingThermal(true));
        handleThermalPrint();
    };

    const onCancelEdit = () => {
        // Refrescar productos (USANDO FUNCION HEREDADA DE FindProducts)
        findProductsRef.current?.refreshProducts();
        // Limpiar tabla de productos
        handleClearTable();
        // Cancelar la edición
        setIsEditing(false);
    };

    const buttonConfigs = [
        {
            icon: FaExchangeAlt,
            btnconf:`relative tooltip-button p-3 m-1 rounded-full shadow hover:shadow-xl bg-amber-500 color-cultured cursor-pointer inline-block`,
            label: t('panel.warehouse.migrate'), id: 'migrate', path: '',
            event: handleMigrateLocation,
            disabled: isSaving,
            editOnly: true,
        },
        {
            icon: IoSaveSharp,
            btnconf:'relative blue-circle-button tooltip-button',
            label: isSaving ? t('panel.warehouse.saving') : t('panel.warehouse.updateList'), id: 'update', path: '',
            event: handleSaveClick,
            disabled: isSaving,
            editOnly: true,
        },
        {
            icon: PiStickerFill,
            btnconf:`relative blue-circle-button tooltip-button`,
            label: t('panel.warehouse.label'), id: 'list', path: '',
            event: handleLabelsStickerPrint,
            disabled: isSaving,
        },
        {
            icon: PiReceiptFill,
            btnconf:`relative blue-circle-button tooltip-button`,
            label: t('panel.warehouse.thermalLabel'), id: 'thermal', path: '',
            event: handleThermalLabelsPrint,
            disabled: isSaving,
        }
    ].filter((config) => !config.editOnly || canEdit);

    return (
        <div className="bg-gradient-to-b min-h-screen from-[rgb(var(--color-bg))] via-[rgb(var(--color-card))] to-[rgb(var(--color-gray))] backdrop-blur-md pt-20 lg:pt-8">
            <Title
                title={t('panel.warehouse.title')}
                icon={FaBoxesPacking}
                back={t('panel.common.back')}
                path='/productivity'
            />
            <div className={isEditing ? 'hidden' : 'block'}>
            <div className="mx-auto max-w-[1700px] xl:px-8 mt-5 overflow-hidden">
                    {!canEdit && (
                        <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[rgb(var(--color-border))]/70 bg-[rgb(var(--color-card))] px-3 py-1 text-xs font-semibold text-[rgb(var(--color-text))] shadow-sm">
                            <FiLock className="text-[rgb(var(--color-galaxy))]" aria-hidden="true" />
                            {t('panel.warehouse.readOnly')}
                        </div>
                    )}
                    {saveStatus.message && (
                        <div
                            className={`text-sm font-semibold mb-2 ${saveStatus.type === 'error' ? 'text-red-600' : 'text-green-600'}`}
                        >
                            {saveStatus.message}
                        </div>
                    )}
                    <div className="grid grid-cols-1 lg:grid-cols-3 mx-auto gap-x-10 gap-y-6 lg:mx-0 px-2 xl:px-0">
                        <div className="bg-[rgb(var(--color-card))] lg:rounded-2xl my-5 py-2 shadow shadow-[rgb(var(--color-galaxy))] w-auto overflow-hidden rounded-xl ">
                            <FindProducts
                                ref={findProductsRef}
                                onAddProduct={handleAddProduct}
                                onRemoveProduct={handleRemoveProduct}
                                addedItems={items}
                                isWarehouse={true}
                            />
                        </div>
                        <div className='grid-cols-1 lg:col-span-2 w-auto'>
                            <TableDescription
                                items={items}
                                buttonConfigs={buttonConfigs}
                                onRemoveProduct={handleRemoveProduct}
                                onUpdateProduct={handleUpdateProduct}
                                handleMouseEnter={handleMouseEnter}
                                handleMouseLeave={handleMouseLeave}
                                visibleTooltip={visibleTooltip}
                                onEditClick={handleEditClick}
                                isSaving={isSaving}
                                canEdit={canEdit}
                            />
                        </div>
                    </div>
                </div>
            </div>
            <div className={isEditing ? 'block' : 'hidden'}>
                <EditRegister
                    prodOverview={prodOverview}
                    onCancelEdit={onCancelEdit}
                    setProdOverview={setProdOverview}
                    onRefreshProducts={() => findProductsRef.current?.refreshProducts?.()}
                />
            </div>
            {/* Modales */}
            <MigrateModal
                isOpen={showModal}
                toggleModal={toggleModal}
                onSubmit={handleModalSubmit}
            />
            {/* Componente oculto para impresión */}
            <div className="print-labels-root">
                <div ref={labelsRef}>
                    <Labels products={items} />
                </div>
            </div>
            {isPrintingThermal && (
                <div className="print-labels-root">
                    <div ref={thermalLabelsRef}>
                        <ThermalLabels products={items} />
                    </div>
                </div>
            )}
        </div>
    );
}
