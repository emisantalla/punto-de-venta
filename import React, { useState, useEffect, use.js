import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, onSnapshot, addDoc, doc, setDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import { ShoppingCart, Package, Calendar, BarChart3, Plus, Trash2, Printer, CheckCircle, Ticket, AlertCircle, Menu, X, Edit2, Eye, EyeOff } from 'lucide-react';

// --- CONFIGURACIÓN DE FIREBASE ---
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

export default function App() {
    // --- ESTADOS DE LA APLICACIÓN ---
    const [user, setUser] = useState(null);
    const [view, setView] = useState('pos'); // 'pos', 'products', 'events', 'arqueos'
    const [isLoading, setIsLoading] = useState(true);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false); // Estado del menú desplegable

    // Datos de Firebase
    const [products, setProducts] = useState([]);
    const [sales, setSales] = useState([]);
    const [arqueosHistory, setArqueosHistory] = useState([]);
    const [currentEvent, setCurrentEvent] = useState({ name: '', date: '' });

    // Estado del Punto de Venta
    const [cart, setCart] = useState([]);

    // Estados de Impresión
    const [printMode, setPrintMode] = useState('none'); // 'none', 'tickets', 'arqueo'
    const [ticketsToPrint, setTicketsToPrint] = useState([]);
    const [arqueoToPrint, setArqueoToPrint] = useState(null);

    // --- AUTENTICACIÓN ---
    useEffect(() => {
        const initAuth = async () => {
            try {
                if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
                    await signInWithCustomToken(auth, __initial_auth_token);
                } else {
                    await signInAnonymously(auth);
                }
            } catch (error) {
                console.error("Error de autenticación:", error);
            }
        };
        initAuth();

        const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
            setUser(currentUser);
            if (currentUser) setIsLoading(false);
        });
        return () => unsubscribe();
    }, []);

    // --- SUSCRIPCIONES A FIREBASE ---
    useEffect(() => {
        if (!user) return;

        const baseRef = (colName) => collection(db, 'artifacts', appId, 'users', user.uid, colName);

        // Productos
        const unsubProducts = onSnapshot(baseRef('products'), (snapshot) => {
            setProducts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        }, console.error);

        // Evento Actual (Settings)
        const unsubSettings = onSnapshot(baseRef('settings'), (snapshot) => {
            const generalDoc = snapshot.docs.find(d => d.id === 'general');
            if (generalDoc) {
                const data = generalDoc.data();
                setCurrentEvent({
                    name: data.currentEvent || '',
                    date: data.currentEventDate || '',
                    rawDate: data.currentEventRawDate || ''
                });
            }
        }, console.error);

        // Ventas
        const unsubSales = onSnapshot(baseRef('sales'), (snapshot) => {
            setSales(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        }, console.error);

        // Arqueos Históricos
        const unsubArqueos = onSnapshot(baseRef('arqueos'), (snapshot) => {
            const history = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            history.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
            setArqueosHistory(history);
        }, console.error);

        return () => {
            unsubProducts();
            unsubSettings();
            unsubSales();
            unsubArqueos();
        };
    }, [user]);

    // --- LÓGICA DE IMPRESIÓN ---
    useEffect(() => {
        if (printMode !== 'none') {
            const timer = setTimeout(() => {
                window.print();
                setPrintMode('none');
                setTicketsToPrint([]);
                setArqueoToPrint(null);
            }, 500);
            return () => clearTimeout(timer);
        }
    }, [printMode]);

    // --- FUNCIONES DEL PUNTO DE VENTA ---
    const addToCart = (product) => {
        setCart(prev => {
            const existing = prev.find(item => item.product.id === product.id);
            if (existing) {
                return prev.map(item =>
                    item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
                );
            }
            return [...prev, { product, quantity: 1 }];
        });
    };

    const removeFromCart = (productId) => {
        setCart(prev => prev.filter(item => item.product.id !== productId));
    };

    const updateQuantity = (productId, delta) => {
        setCart(prev => prev.map(item => {
            if (item.product.id === productId) {
                const newQuantity = Math.max(1, item.quantity + delta);
                return { ...item, quantity: newQuantity };
            }
            return item;
        }));
    };

    const cartTotal = cart.reduce((sum, item) => sum + (item.product.price * item.quantity), 0);

    const processSale = async () => {
        if (!user || cart.length === 0 || !currentEvent.name) return;

        const newSale = {
            eventName: currentEvent.name,
            eventDate: currentEvent.date,
            timestamp: new Date().toISOString(),
            items: cart.map(item => ({
                id: item.product.id,
                name: item.product.name,
                price: item.product.price,
                quantity: item.quantity,
                total: item.product.price * item.quantity
            })),
            total: cartTotal
        };

        try {
            await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'sales'), newSale);

            const ticketsToGenerate = [];
            const currentTimestamp = new Date().toLocaleString();

            cart.forEach(item => {
                for (let i = 0; i < item.quantity; i++) {
                    ticketsToGenerate.push({
                        eventName: currentEvent.name,
                        eventDate: currentEvent.date,
                        productName: item.product.name,
                        price: item.product.price,
                        date: currentTimestamp,
                        ticketId: Math.random().toString(36).substring(2, 8).toUpperCase()
                    });
                }
            });

            setTicketsToPrint(ticketsToGenerate);
            setPrintMode('tickets');
            setCart([]);
        } catch (error) {
            console.error("Error al procesar venta:", error);
            alert("Error al procesar la venta.");
        }
    };

    if (isLoading) {
        return <div className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-500">Cargando sistema...</div>;
    }

    return (
        <div className="min-h-screen bg-gray-100 flex font-sans overflow-hidden">

            {/* ESTILOS DE IMPRESIÓN OPTIMIZADOS PARA COMANDERA 80mm */}
            <style>{`
        @media screen {
          .print-area { display: none !important; }
        }
        @media print {
          @page {
            margin: 0; /* Eliminar márgenes del navegador para no gastar papel extra */
          }
          body * { visibility: hidden; }
          .print-area, .print-area * { visibility: visible; }
          .print-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 80mm; /* Forzar ancho de comandera estándar */
            display: block !important;
            padding: 0;
            margin: 0;
            font-family: 'Courier New', Courier, monospace; /* Fuente de alto contraste */
            color: #000;
          }
          .ticket-page {
            width: 100%;
            padding: 2mm;
            padding-bottom: 5mm; /* Pequeño margen para la cuchilla */
            margin: 0;
            page-break-after: always; /* ACTIVA EL CORTE DE LA IMPRESORA */
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            align-items: center;
          }
          .ticket-page:last-child {
            page-break-after: auto;
          }
          .text-xs { font-size: 10px; line-height: 1.2; }
          .text-sm { font-size: 12px; line-height: 1.2; }
          .text-lg { font-size: 16px; line-height: 1.1; }
          .text-xl { font-size: 20px; line-height: 1.1; }
          .text-2xl { font-size: 24px; line-height: 1; }
          .font-black { font-weight: 900; }
          .font-bold { font-weight: bold; }
          .uppercase { text-transform: uppercase; }
          .text-center { text-align: center; }
          .w-full { width: 100%; }
          .border-y { border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 4mm 0; margin: 2mm 0; }
        }
      `}</style>

            {/* ÁREA DE IMPRESIÓN OCULTA */}
            <div className="print-area">
                {printMode === 'tickets' && ticketsToPrint.map((ticket, idx) => (
                    <div key={idx} className="ticket-page text-center">
                        <div className="font-bold text-lg uppercase leading-tight">{ticket.eventName}</div>
                        {ticket.eventDate && <div className="text-sm mt-1">{ticket.eventDate}</div>}

                        <div className="border-y w-full flex flex-col items-center justify-center">
                            <span className="text-xs">VALE POR 1</span>
                            <div className="font-black text-2xl uppercase mt-1 leading-none">{ticket.productName}</div>
                        </div>

                        <div className="text-xl font-bold mt-1">${ticket.price.toFixed(2)}</div>
                        <div className="text-xs mt-2">{ticket.date}</div>
                        <div className="text-xs mt-1">TK: {ticket.ticketId}</div>
                    </div>
                ))}

                {printMode === 'arqueo' && arqueoToPrint && (
                    <div className="ticket-page">
                        <h2 className="font-bold text-xl text-center mb-1">ARQUEO DE CAJA</h2>
                        <h3 className="font-bold text-md text-center">{arqueoToPrint.eventName}</h3>
                        {arqueoToPrint.eventDate && <p className="text-sm text-center">{arqueoToPrint.eventDate}</p>}
                        <p className="text-xs text-center mt-2 mb-2">Generado: {arqueoToPrint.date}</p>

                        <div className="w-full border-t border-black pt-2 mt-2">
                            <table style={{ width: '100%', fontSize: '12px', textAlign: 'left' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid #000' }}>
                                        <th>Prod</th>
                                        <th style={{ textAlign: 'center' }}>C.</th>
                                        <th style={{ textAlign: 'right' }}>Tot</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {arqueoToPrint.details.map((item, idx) => (
                                        <tr key={idx}>
                                            <td>{item.name.substring(0, 10)}</td>
                                            <td style={{ textAlign: 'center' }}>{item.quantity}</td>
                                            <td style={{ textAlign: 'right' }}>${item.total.toFixed(0)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <div className="w-full border-t border-black pt-2 mt-2 flex justify-between font-bold text-lg">
                            <span>TOTAL:</span>
                            <span>${arqueoToPrint.grandTotal.toFixed(2)}</span>
                        </div>
                        <p className="text-center mt-4 text-xs">Fin del reporte</p>
                    </div>
                )}
            </div>

            {/* --- OVERLAY PARA EL MENÚ MÓVIL --- */}
            {isSidebarOpen && (
                <div
                    className="fixed inset-0 bg-black/40 z-40 transition-opacity no-print"
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}

            {/* --- SIDEBAR DESPLEGABLE (DRAWER) --- */}
            <div className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-white transform transition-transform duration-300 ease-in-out no-print ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
                }`}>
                <div className="h-16 flex items-center justify-between px-6 border-b border-slate-800">
                    <div className="flex items-center">
                        <Ticket className="w-8 h-8 text-blue-400" />
                        <span className="ml-3 font-bold text-xl">TicketPOS</span>
                    </div>
                    <button onClick={() => setIsSidebarOpen(false)} className="text-slate-400 hover:text-white">
                        <X className="w-6 h-6" />
                    </button>
                </div>
                <nav className="flex-1 py-4">
                    <NavItem icon={<ShoppingCart />} label="Punto de Venta" active={view === 'pos'} onClick={() => { setView('pos'); setIsSidebarOpen(false); }} />
                    <NavItem icon={<Package />} label="Productos" active={view === 'products'} onClick={() => { setView('products'); setIsSidebarOpen(false); }} />
                    <NavItem icon={<Calendar />} label="Eventos" active={view === 'events'} onClick={() => { setView('events'); setIsSidebarOpen(false); }} />
                    <NavItem icon={<BarChart3 />} label="Arqueos" active={view === 'arqueos'} onClick={() => { setView('arqueos'); setIsSidebarOpen(false); }} />
                </nav>
            </div>

            {/* --- CONTENIDO PRINCIPAL --- */}
            <main className="flex-1 flex flex-col h-screen w-full no-print">
                {/* Cabecera general */}
                <header className="h-16 bg-white border-b flex items-center justify-between px-4 shrink-0 shadow-sm z-10">
                    <div className="flex items-center">
                        <button
                            onClick={() => setIsSidebarOpen(true)}
                            className="p-2 mr-3 bg-gray-100 rounded-md text-gray-600 hover:bg-gray-200 transition-colors"
                        >
                            <Menu className="w-6 h-6" />
                        </button>
                        <h1 className="text-xl font-bold text-gray-800 truncate">
                            {view === 'pos' && 'Terminal de Venta'}
                            {view === 'products' && 'Gestión de Productos'}
                            {view === 'events' && 'Gestión de Eventos'}
                            {view === 'arqueos' && 'Arqueo de Caja'}
                        </h1>
                    </div>

                    <div className="hidden sm:flex items-center text-sm bg-blue-50 text-blue-800 px-4 py-2 rounded-lg font-medium border border-blue-200 max-w-[50%]">
                        <span className="mr-2 w-2.5 h-2.5 rounded-full bg-blue-500 animate-pulse shrink-0"></span>
                        <div className="truncate">
                            Evento: {currentEvent.name ?
                                <span className="font-bold">{currentEvent.name} {currentEvent.date && `(${currentEvent.date})`}</span>
                                : <span className="text-red-500 italic">No configurado</span>}
                        </div>
                    </div>
                </header>

                {/* Vistas dinámicas */}
                <div className="flex-1 overflow-hidden">
                    {view === 'pos' && (
                        <POSView
                            products={products}
                            currentEvent={currentEvent}
                            cart={cart}
                            addToCart={addToCart}
                            removeFromCart={removeFromCart}
                            updateQuantity={updateQuantity}
                            cartTotal={cartTotal}
                            processSale={processSale}
                        />
                    )}
                    {view === 'products' && <ProductsView products={products} user={user} />}
                    {view === 'events' && <EventsView currentEvent={currentEvent} user={user} />}
                    {view === 'arqueos' && (
                        <ArqueosView
                            sales={sales}
                            currentEvent={currentEvent}
                            user={user}
                            history={arqueosHistory}
                            onPrintArqueo={(data) => {
                                setArqueoToPrint(data);
                                setPrintMode('arqueo');
                            }}
                        />
                    )}
                </div>
            </main>
        </div>
    );
}

// --- COMPONENTES SECUNDARIOS ---

function NavItem({ icon, label, active, onClick }) {
    return (
        <button
            onClick={onClick}
            className={`w-full flex items-center justify-start px-6 py-3 mb-1 transition-colors ${active ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
        >
            <span className="w-6 h-6">{icon}</span>
            <span className="ml-4 font-medium">{label}</span>
        </button>
    );
}

// 1. VISTA: PUNTO DE VENTA (80/20 Layout)
function POSView({ products, currentEvent, cart, addToCart, removeFromCart, updateQuantity, cartTotal, processSale }) {
    const visibleProducts = products.filter(p => p.isVisible !== false);

    if (!currentEvent.name) {
        return (
            <div className="flex flex-col items-center justify-center h-full text-center max-w-md mx-auto p-4">
                <AlertCircle className="w-16 h-16 text-yellow-500 mb-4" />
                <h2 className="text-2xl font-bold text-gray-800 mb-2">No hay un evento activo</h2>
                <p className="text-gray-600 mb-6">Abre el menú, ve a la pestaña de "Eventos" y define el evento actual para comenzar a vender.</p>
            </div>
        );
    }

    return (
        <div className="flex flex-row h-full w-full">

            {/* SECCIÓN IZQUIERDA: PRODUCTOS (80%) */}
            <div className="w-4/5 h-full p-2 bg-gray-100 overflow-y-auto">
                {visibleProducts.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-gray-400">
                        <Package className="w-12 h-12 mb-2" />
                        <p>No hay productos disponibles</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 pb-20">
                        {visibleProducts.map(product => (
                            <button
                                key={product.id}
                                onClick={() => addToCart(product)}
                                className="bg-white hover:bg-blue-50 border-2 border-transparent hover:border-blue-400 transition-all rounded-lg p-3 flex flex-col items-center justify-center text-center h-28 shadow-sm active:scale-95"
                            >
                                <span className="font-bold text-gray-800 mb-1 text-sm md:text-base leading-tight line-clamp-2">
                                    {product.name}
                                </span>
                                <span className="text-blue-700 font-black text-lg mt-auto">
                                    ${product.price.toFixed(0)}
                                </span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* SECCIÓN DERECHA: CARRITO (20%) */}
            <div className="w-1/5 min-w-[220px] bg-white shadow-[-4px_0_15px_-3px_rgba(0,0,0,0.1)] flex flex-col h-full border-l border-gray-200 z-10">
                <div className="p-3 border-b bg-slate-50">
                    <h2 className="text-sm font-bold text-gray-800 flex items-center justify-between">
                        Venta Actual
                        <span className="bg-blue-600 text-white text-xs px-2 py-1 rounded-full">
                            {cart.reduce((sum, item) => sum + item.quantity, 0)} items
                        </span>
                    </h2>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-2">
                    {cart.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-gray-300 space-y-2 p-4 text-center">
                            <ShoppingCart className="w-8 h-8 opacity-50" />
                            <p className="text-xs">Selecciona productos de la izquierda</p>
                        </div>
                    ) : (
                        cart.map((item, idx) => (
                            <div key={idx} className="flex flex-col p-2 bg-gray-50 rounded border border-gray-100 text-sm">
                                <div className="flex justify-between items-start mb-1">
                                    <span className="font-bold text-gray-800 leading-tight line-clamp-2 pr-1">{item.product.name}</span>
                                    <button onClick={() => removeFromCart(item.product.id)} className="text-red-400 hover:text-red-600 shrink-0">
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                                <div className="flex justify-between items-end mt-1">
                                    <div className="flex items-center bg-white rounded border border-gray-200">
                                        <button onClick={() => updateQuantity(item.product.id, -1)} className="px-2 py-0.5 text-gray-600 hover:bg-gray-100 font-bold">-</button>
                                        <span className="px-2 font-bold text-xs">{item.quantity}</span>
                                        <button onClick={() => updateQuantity(item.product.id, 1)} className="px-2 py-0.5 text-gray-600 hover:bg-gray-100 font-bold">+</button>
                                    </div>
                                    <span className="font-black text-blue-700">${(item.product.price * item.quantity).toFixed(0)}</span>
                                </div>
                            </div>
                        ))
                    )}
                </div>

                <div className="p-3 border-t bg-white">
                    <div className="flex flex-col items-end mb-3">
                        <span className="text-xs font-bold text-gray-500 uppercase">Total a cobrar</span>
                        <span className="font-black text-blue-700 text-3xl">${cartTotal.toFixed(2)}</span>
                    </div>
                    <button
                        onClick={processSale}
                        disabled={cart.length === 0}
                        className={`w-full py-4 rounded-lg flex flex-col items-center justify-center transition-all shadow-md
              ${cart.length > 0 ? 'bg-green-600 hover:bg-green-700 text-white' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}
                    >
                        <Printer className="w-6 h-6 mb-1" />
                        <span className="font-bold text-sm uppercase">Imprimir</span>
                    </button>
                </div>
            </div>
        </div>
    );
}

// 2. VISTA: GESTIÓN DE PRODUCTOS
function ProductsView({ products, user }) {
    const [name, setName] = useState('');
    const [price, setPrice] = useState('');
    const [editingId, setEditingId] = useState(null);
    const nameInputRef = useRef(null);
    const priceInputRef = useRef(null);

    useEffect(() => {
        if (nameInputRef.current) {
            nameInputRef.current.focus();
        }
    }, []);

    const handleNameKeyDown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault(); // Evita que se envíe el formulario prematuramente
            if (name.trim() !== '') {
                priceInputRef.current?.focus();
            }
        }
    };

    const handleSave = async (e) => {
        e.preventDefault();
        if (!name || !price || isNaN(price) || !user) return;
        try {
            if (editingId) {
                await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'products', editingId), {
                    name,
                    price: parseFloat(price)
                });
                setEditingId(null);
            } else {
                await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'products'), {
                    name,
                    price: parseFloat(price),
                    isVisible: true
                });
            }
            setName('');
            setPrice('');
            // Volvemos a hacer foco en el primer input luego de guardar y limpiar
            setTimeout(() => {
                nameInputRef.current?.focus();
            }, 10);
        } catch (err) { console.error("Error saving product", err); }
    };

    const handleEdit = (product) => {
        setEditingId(product.id);
        setName(product.name);
        setPrice(product.price.toString());
        nameInputRef.current?.focus();
    };

    const handleToggleVisibility = async (product) => {
        if (!user) return;
        try {
            const currentVisibility = product.isVisible !== false; // true por defecto en elementos viejos
            await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'products', product.id), {
                isVisible: !currentVisibility
            });
        } catch (err) { console.error("Error toggling visibility", err); }
    };

    const handleDelete = async (id) => {
        if (!user) return;
        try {
            await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'products', id));
        } catch (err) { console.error("Error deleting product", err); }
    };

    return (
        <div className="max-w-4xl mx-auto space-y-6 p-4 md:p-6 overflow-y-auto h-full">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
                <h2 className="text-xl font-bold mb-4 flex items-center">
                    {editingId ? <Edit2 className="mr-2" /> : <Plus className="mr-2" />}
                    {editingId ? 'Editar Producto' : 'Nuevo Producto'}
                </h2>
                <form onSubmit={handleSave} className="flex flex-col sm:flex-row gap-4 items-end">
                    <div className="flex-1 w-full">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Nombre del Producto</label>
                        <input
                            ref={nameInputRef}
                            type="text"
                            value={name}
                            onChange={e => setName(e.target.value)}
                            onKeyDown={handleNameKeyDown}
                            required
                            placeholder="Ej: Hamburguesa Completa"
                            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                    </div>
                    <div className="w-full sm:w-48">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Precio ($)</label>
                        <input
                            ref={priceInputRef}
                            type="number"
                            step="0.01"
                            min="0"
                            value={price}
                            onChange={e => setPrice(e.target.value)}
                            required
                            placeholder="Ej: 1500"
                            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                    </div>
                    <div className="flex gap-2 w-full sm:w-auto">
                        <button type="submit" className="flex-1 sm:flex-none px-6 py-2 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg h-[42px] transition-colors">
                            {editingId ? 'Actualizar' : 'Guardar'}
                        </button>
                        {editingId && (
                            <button
                                type="button"
                                onClick={() => {
                                    setEditingId(null);
                                    setName('');
                                    setPrice('');
                                    nameInputRef.current?.focus();
                                }}
                                className="flex-1 sm:flex-none px-4 py-2 bg-gray-500 hover:bg-gray-600 text-white font-medium rounded-lg h-[42px] transition-colors"
                            >
                                Cancelar
                            </button>
                        )}
                    </div>
                </form>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                <table className="w-full text-left">
                    <thead className="bg-gray-50 border-b">
                        <tr>
                            <th className="px-6 py-3 text-sm font-semibold text-gray-600">Nombre</th>
                            <th className="px-6 py-3 text-sm font-semibold text-gray-600">Precio</th>
                            <th className="px-6 py-3 text-sm font-semibold text-gray-600 text-center">Estado</th>
                            <th className="px-6 py-3 text-sm font-semibold text-gray-600 text-right">Acciones</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {products.length === 0 ? (
                            <tr><td colSpan="4" className="px-6 py-8 text-center text-gray-500">No hay productos cargados.</td></tr>
                        ) : (
                            products.map(p => {
                                const isVisible = p.isVisible !== false;
                                return (
                                    <tr key={p.id} className={`hover:bg-gray-50 transition-colors ${!isVisible ? 'opacity-60 bg-gray-50' : ''}`}>
                                        <td className="px-6 py-3 font-medium text-gray-800">{p.name}</td>
                                        <td className="px-6 py-3 text-blue-600 font-semibold">${p.price.toFixed(2)}</td>
                                        <td className="px-6 py-3 text-center">
                                            <span className={`text-xs px-2 py-1 rounded-full font-medium ${isVisible ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'}`}>
                                                {isVisible ? 'Visible' : 'Oculto'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-3 text-right">
                                            <div className="flex justify-end items-center gap-1">
                                                <button
                                                    title={isVisible ? "Ocultar en POS" : "Mostrar en POS"}
                                                    onClick={() => handleToggleVisibility(p)}
                                                    className="text-gray-500 hover:text-gray-700 p-2 rounded-full hover:bg-gray-200 transition-colors"
                                                >
                                                    {isVisible ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
                                                </button>
                                                <button
                                                    title="Editar"
                                                    onClick={() => handleEdit(p)}
                                                    className="text-blue-500 hover:text-blue-700 p-2 rounded-full hover:bg-blue-50 transition-colors"
                                                >
                                                    <Edit2 className="w-5 h-5" />
                                                </button>
                                                <button
                                                    title="Eliminar"
                                                    onClick={() => handleDelete(p.id)}
                                                    className="text-red-500 hover:text-red-700 p-2 rounded-full hover:bg-red-50 transition-colors"
                                                >
                                                    <Trash2 className="w-5 h-5" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// 3. VISTA: GESTIÓN DE EVENTOS
function EventsView({ currentEvent, user }) {
    const [eventName, setEventName] = useState('');
    const [eventDateRaw, setEventDateRaw] = useState('');

    useEffect(() => {
        if (currentEvent) {
            setEventName(currentEvent.name || '');
            setEventDateRaw(currentEvent.rawDate || '');
        }
    }, [currentEvent]);

    const handleSave = async (e) => {
        e.preventDefault();
        if (!user || !eventName) return;

        // Formatear fecha de YYYY-MM-DD a DD/MM/AAAA para impresión
        let formattedDate = '';
        if (eventDateRaw) {
            const [year, month, day] = eventDateRaw.split('-');
            if (year && month && day) {
                formattedDate = `${day}/${month}/${year}`;
            }
        }

        try {
            await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), {
                currentEvent: eventName,
                currentEventDate: formattedDate,
                currentEventRawDate: eventDateRaw
            });
            alert("Evento configurado correctamente.");
        } catch (err) { console.error("Error setting event", err); }
    };

    return (
        <div className="p-4 md:p-6 overflow-y-auto h-full">
            <div className="max-w-xl mx-auto mt-4 bg-white p-8 rounded-xl shadow-sm border border-gray-200">
                <div className="text-center mb-6">
                    <Calendar className="w-16 h-16 text-blue-500 mx-auto mb-4" />
                    <h2 className="text-2xl font-bold mb-2 text-gray-800">Configuración del Evento</h2>
                    <p className="text-gray-500 text-sm">Los datos ingresados aparecerán en todos los tickets impresos y se usarán en los reportes de caja.</p>
                </div>

                <form onSubmit={handleSave} className="space-y-4">
                    <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1">Nombre del Evento *</label>
                        <input
                            type="text"
                            value={eventName}
                            onChange={e => setEventName(e.target.value)}
                            required
                            placeholder="Ej: Feria Escolar - Día 1"
                            className="w-full px-4 py-3 text-lg border-2 rounded-xl focus:border-blue-500 outline-none transition-all"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1">Fecha (Opcional)</label>
                        <input
                            type="date"
                            value={eventDateRaw}
                            onChange={e => setEventDateRaw(e.target.value)}
                            className="w-full px-4 py-3 text-lg border-2 rounded-xl focus:border-blue-500 outline-none transition-all"
                        />
                    </div>

                    <button type="submit" className="w-full mt-4 py-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl flex justify-center items-center text-lg transition-colors shadow-lg">
                        <CheckCircle className="mr-2" /> Guardar Evento Activo
                    </button>
                </form>
            </div>
        </div>
    );
}

// 4. VISTA: ARQUEO DE CAJA
function ArqueosView({ sales, currentEvent, user, history, onPrintArqueo }) {
    const currentSales = useMemo(() => {
        // Filtrar usando el nombre del evento actual
        return sales.filter(s => s.eventName === currentEvent.name);
    }, [sales, currentEvent]);

    const arqueoData = useMemo(() => {
        const detailsMap = {};
        let grandTotal = 0;

        currentSales.forEach(sale => {
            grandTotal += sale.total;
            sale.items.forEach(item => {
                if (!detailsMap[item.name]) {
                    detailsMap[item.name] = { name: item.name, quantity: 0, total: 0 };
                }
                detailsMap[item.name].quantity += item.quantity;
                detailsMap[item.name].total += item.total;
            });
        });

        return {
            eventName: currentEvent.name,
            eventDate: currentEvent.date,
            date: new Date().toLocaleString(),
            details: Object.values(detailsMap).sort((a, b) => b.quantity - a.quantity),
            grandTotal
        };
    }, [currentSales, currentEvent]);

    const handleCerrarCaja = async () => {
        if (!user || !currentEvent.name || currentSales.length === 0) return;

        try {
            const reportData = {
                eventName: currentEvent.name,
                eventDate: currentEvent.date,
                timestamp: new Date().toISOString(),
                details: arqueoData.details,
                grandTotal: arqueoData.grandTotal,
                salesCount: currentSales.length
            };

            await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'arqueos'), reportData);
            onPrintArqueo(arqueoData);
        } catch (err) {
            console.error("Error al guardar arqueo", err);
        }
    };

    return (
        <div className="p-4 md:p-6 overflow-y-auto h-full space-y-6">

            <div className="max-w-5xl mx-auto bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                <div className="bg-slate-800 text-white p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                        <h2 className="text-xl font-bold">Caja Activa: {currentEvent.name || 'Sin Configurar'}</h2>
                        <p className="text-slate-300 text-sm mt-1">Ventas registradas: {currentSales.length}</p>
                    </div>
                    <button
                        onClick={handleCerrarCaja}
                        disabled={!currentEvent.name || currentSales.length === 0}
                        className="bg-green-500 hover:bg-green-400 text-white px-6 py-3 rounded-lg font-bold flex items-center shadow-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors w-full md:w-auto justify-center"
                    >
                        <Printer className="mr-2" /> Imprimir Arqueo
                    </button>
                </div>

                <div className="p-4 md:p-6">
                    {currentSales.length === 0 ? (
                        <p className="text-center text-gray-500 py-8">No hay ventas registradas en la caja actual.</p>
                    ) : (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left mb-6 min-w-[500px]">
                                    <thead className="bg-gray-50 border-b">
                                        <tr>
                                            <th className="px-4 py-3 text-sm font-semibold text-gray-600">Producto</th>
                                            <th className="px-4 py-3 text-sm font-semibold text-gray-600 text-center">Cantidad</th>
                                            <th className="px-4 py-3 text-sm font-semibold text-gray-600 text-right">Recaudación</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {arqueoData.details.map((item, idx) => (
                                            <tr key={idx} className="hover:bg-gray-50">
                                                <td className="px-4 py-3 text-gray-800 font-medium">{item.name}</td>
                                                <td className="px-4 py-3 text-center text-gray-700">{item.quantity}</td>
                                                <td className="px-4 py-3 text-right font-bold text-blue-600">${item.total.toFixed(2)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="flex justify-end pt-4 border-t-2 border-gray-200">
                                <div className="text-2xl md:text-3xl">
                                    <span className="text-gray-500 font-medium mr-4">Total Recaudado:</span>
                                    <span className="font-black text-gray-900">${arqueoData.grandTotal.toFixed(2)}</span>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {history.length > 0 && (
                <div className="max-w-5xl mx-auto bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                    <h3 className="text-lg font-bold mb-4 text-gray-700">Historial de Arqueos</h3>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {history.map(arq => (
                            <div key={arq.id} className="border rounded-xl p-4 bg-gray-50 hover:border-blue-400 hover:bg-blue-50 transition-colors cursor-pointer"
                                onClick={() => onPrintArqueo({
                                    eventName: arq.eventName,
                                    eventDate: arq.eventDate,
                                    date: new Date(arq.timestamp).toLocaleString(),
                                    details: arq.details,
                                    grandTotal: arq.grandTotal
                                })}>
                                <h4 className="font-bold text-gray-800 line-clamp-1">{arq.eventName}</h4>
                                {arq.eventDate && <p className="text-xs text-gray-500">{arq.eventDate}</p>}
                                <p className="text-xs text-gray-400 mt-1">{new Date(arq.timestamp).toLocaleString()}</p>
                                <div className="flex justify-between items-end mt-4">
                                    <span className="text-sm font-medium text-gray-600">{arq.salesCount} ventas</span>
                                    <span className="font-black text-blue-700">${arq.grandTotal.toFixed(2)}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}