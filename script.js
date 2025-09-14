class AnnotationTool {
    constructor() {
        this.canvas = document.getElementById('annotationCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.backgroundImage = document.getElementById('backgroundImage');
        
        this.isDrawing = false;
        this.startX = 0;
        this.startY = 0;
        
        this.annotations = {
            inputs: []
        };
        
        this.selectedAnnotation = null;
        this.editingAnnotation = null;
        this.globalEditMode = false;
        
        // Drag and resize functionality
        this.isDragging = false;
        this.isResizing = false;
        this.dragStartX = 0;
        this.dragStartY = 0;
        this.dragTarget = null;
        this.resizeHandle = null;
        this.originalBbox = null;
        
        this.setupEventListeners();
        this.updateCanvas();
    }

    toggleGlobalEditMode() {
        this.globalEditMode = !this.globalEditMode;
        if (this.globalEditMode) this.editingAnnotation = null;
        this.canvas.style.cursor = this.globalEditMode ? 'pointer' : 'crosshair';
        this.updateCanvas();
    }

    setupEventListeners() {
        // Image upload
        document.getElementById('imageInput').addEventListener('change', (e) => {
            this.loadImage(e.target.files[0]);
        });

        // JSON import
        document.getElementById('jsonInput').addEventListener('change', (e) => {
            this.importJSON(e.target.files[0]);
        });

        // Canvas events
        this.canvas.addEventListener('mousedown', (e) => this.handleMouseDown(e));
        this.canvas.addEventListener('mousemove', (e) => this.handleMouseMove(e));
        this.canvas.addEventListener('mouseup', (e) => this.handleMouseUp(e));

        // Export and clear buttons
        document.getElementById('exportBtn').addEventListener('click', () => this.exportJSON());
        document.getElementById('clearBtn').addEventListener('click', () => this.clearAll());

        // Edit buttons
        document.getElementById('editInputBtn').addEventListener('click', () => this.updateAnnotation());
        document.getElementById('cancelEditBtn').addEventListener('click', () => this.clearEditMode());

        // Edit mode toggle
        document.getElementById('editModeToggle').addEventListener('change', (e) => {
            this.toggleGlobalEditMode(e.target.checked);
        });
    }

    loadImage(file) {
        if (!file) return;
        
        // Check file size (max 100MB)
        const maxSize = 100 * 1024 * 1024;
        if (file.size > maxSize) {
            alert('File is too large. Please use a file smaller than 100MB.');
            return;
        }
        
        const isTiff = file.name.toLowerCase().match(/\.tiff?$/);
        isTiff ? this.loadTiffFile(file) : this.loadRegularImage(file);
    }

    loadRegularImage(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            this.backgroundImage.onload = () => {
                this.canvas.width = this.backgroundImage.naturalWidth;
                this.canvas.height = this.backgroundImage.naturalHeight;
                this.updateCanvas();
            };
            this.backgroundImage.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }

    loadTiffFile(file) {
        alert(`Loading ${file.name}... Please wait.`);
        
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                if (typeof Tiff === 'undefined') {
                    throw new Error('TIFF library not available');
                }
                
                const tiff = new Tiff({ buffer: e.target.result });
                const canvas = tiff.toCanvas();
                
                if (!canvas) {
                    throw new Error('Failed to convert TIFF to canvas');
                }
                
                this.loadTiffImage(canvas.toDataURL('image/png'));
                
            } catch (error) {
                this.handleTiffError(file, error);
            }
        };
        
        reader.onerror = (error) => {
            this.handleTiffError(file, error);
        };
        
        reader.readAsArrayBuffer(file);
    }
    
    loadTiffImage(dataUrl) {
        this.backgroundImage.onload = () => {
            this.canvas.width = this.backgroundImage.naturalWidth;
            this.canvas.height = this.backgroundImage.naturalHeight;
            this.updateCanvas();
        };
        
        this.backgroundImage.onerror = () => {
            alert('Failed to display the processed TIFF image.');
        };
        
        this.backgroundImage.src = dataUrl;
    }
    
    handleTiffError(file, error) {
        this.tryDirectLoading(file).catch(() => {
            this.showTiffError(file, error);
        });
    }
    
    tryDirectLoading(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            this.backgroundImage.onload = () => {
                URL.revokeObjectURL(url);
                this.canvas.width = this.backgroundImage.naturalWidth;
                this.canvas.height = this.backgroundImage.naturalHeight;
                this.updateCanvas();
                resolve();
            };
            
            this.backgroundImage.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('Direct loading failed'));
            };
            
            this.backgroundImage.src = url;
        });
    }
    
    showTiffError(file, error) {
        const message = `Unable to load TIFF file: ${file.name}\nError: ${error ? error.message : 'Unknown error'}\n\nTry converting to PNG/JPG or use a different file. The tool works best with PNG, JPG, GIF, and WebP formats.`;
        alert(message);
        console.error('TIFF loading failed:', file.name, error);
    }

    importJSON(file) {
        if (!file) return;
        
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const jsonData = JSON.parse(e.target.result);
                this.loadFromJSON(jsonData);
            } catch (error) {
                alert('Error reading JSON file: ' + error.message);
            }
        };
        reader.readAsText(file);
    }

    loadFromJSON(jsonData) {
        // Clear existing annotations
        this.annotations = { inputs: [] };
        
        // Set form properties
        document.getElementById('templateName').value = jsonData.templateName || '';
        document.getElementById('documentLanguage').value = jsonData.documentLanguage || 'eng';
        document.getElementById('numberOfPages').value = jsonData.numberOfPages || 1;
        
        // Process inputs
        if (jsonData.inputs) {
            jsonData.inputs.forEach(input => {
                const inputAnnotation = {
                    id: this.generateId(),
                    name: input.name,
                    type: input.type || 'text',
                    lang: input.lang || 'eng',
                    position: input.position
                };
                this.annotations.inputs.push(inputAnnotation);
            });
        }
        
        this.updateCanvas();
        this.updateAnnotationsList();
        this.clearEditMode();
    }



    getMousePos(e) {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: (e.clientX - rect.left) * (this.canvas.width / rect.width),
            y: (e.clientY - rect.top) * (this.canvas.height / rect.height)
        };
    }

    handleMouseDown(e) {
        const pos = this.getMousePos(e);
        
        // In global edit mode, check for direct interaction with annotations
        if (this.globalEditMode) {
            const clickedAnnotation = this.getAnnotationAtPoint(pos.x, pos.y);
            
            if (clickedAnnotation) {
                // Set this annotation as the editing target
                this.setEditingAnnotation(clickedAnnotation.id);
                
                // Check if clicking on resize handle
                const resizeHandle = this.getResizeHandle(clickedAnnotation, pos.x, pos.y);
                if (resizeHandle) {
                    this.startResize(clickedAnnotation, resizeHandle, pos.x, pos.y);
                    return;
                }
                
                // Start dragging
                this.startDrag(clickedAnnotation, pos.x, pos.y);
                return;
            }
        }
        
        // Check if we're in individual edit mode and clicking on the edited annotation
        if (this.editingAnnotation && !this.globalEditMode) {
            const clickedAnnotation = this.getAnnotationAtPoint(pos.x, pos.y);
            
            if (clickedAnnotation && clickedAnnotation.id === this.editingAnnotation) {
                // Check if clicking on resize handle
                const resizeHandle = this.getResizeHandle(clickedAnnotation, pos.x, pos.y);
                if (resizeHandle) {
                    this.startResize(clickedAnnotation, resizeHandle, pos.x, pos.y);
                    return;
                }
                
                // Start dragging
                this.startDrag(clickedAnnotation, pos.x, pos.y);
                return;
            }
        }
        
        // Default drawing behavior (only if not in global edit mode)
        if (!this.globalEditMode) {
            this.startDrawing(e);
        }
    }

    handleMouseMove(e) {
        const pos = this.getMousePos(e);
        
        if (this.isDragging) {
            this.updateDrag(pos.x, pos.y);
        } else if (this.isResizing) {
            this.updateResize(pos.x, pos.y);
        } else {
            // Update cursor based on what's under mouse
            this.updateCursor(pos.x, pos.y);
            this.draw(e);
        }
    }

    handleMouseUp(e) {
        if (this.isDragging) {
            this.endDrag();
        } else if (this.isResizing) {
            this.endResize();
        } else {
            this.stopDrawing(e);
        }
    }

    startDrawing(e) {
        const pos = this.getMousePos(e);
        this.isDrawing = true;
        this.startX = pos.x;
        this.startY = pos.y;
    }

    draw(e) {
        if (!this.isDrawing) return;
        
        const pos = this.getMousePos(e);
        this.updateCanvas();
        
        // Draw current rectangle
        this.ctx.strokeStyle = '#333';
        this.ctx.lineWidth = 2;
        this.ctx.setLineDash([5, 5]);
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
        
        const width = pos.x - this.startX;
        const height = pos.y - this.startY;
        
        this.ctx.fillRect(this.startX, this.startY, width, height);
        this.ctx.strokeRect(this.startX, this.startY, width, height);
        this.ctx.setLineDash([]);
    }

    stopDrawing(e) {
        if (!this.isDrawing) return;
        this.isDrawing = false;
        
        const pos = this.getMousePos(e);
        const bbox = [
            [Math.min(this.startX, pos.x), Math.min(this.startY, pos.y)],
            [Math.max(this.startX, pos.x), Math.max(this.startY, pos.y)]
        ];
        
        // Ensure minimum size
        if (Math.abs(bbox[1][0] - bbox[0][0]) < 10 || Math.abs(bbox[1][1] - bbox[0][1]) < 10) {
            this.updateCanvas();
            return;
        }
        
        // If we're in edit mode, update the bounding box
        if (this.editingAnnotation) {
            this.updateAnnotationBoundingBox(bbox);
        } else {
            this.createAnnotation(bbox);
        }
        
        this.updateCanvas();
        this.updateAnnotationsList();
        this.updateDropdowns();
    }

    createAnnotation(bbox) {
        if (this.editingAnnotation) {
            return;
        }

        const inputName = document.getElementById('inputName').value.trim();
        const inputType = document.getElementById('inputType').value;
        const inputLang = document.getElementById('inputLang').value;
        
        if (!inputName) {
            alert('Please enter input name');
            return;
        }
        
        this.annotations.inputs.push({
            id: this.generateId(),
            name: inputName,
            type: inputType,
            lang: inputLang,
            position: bbox
        });
        
        document.getElementById('inputName').value = '';
        document.getElementById('inputType').value = 'text';
        document.getElementById('inputLang').value = 'eng';
    }

    updateAnnotationBoundingBox(bbox) {
        if (!this.editingAnnotation) {
            console.log('No annotation being edited');
            return;
        }

        console.log('Updating bounding box for:', this.editingAnnotation);
        const annotation = this.findAnnotationById(this.editingAnnotation);
        if (annotation) {
            console.log('Found annotation:', annotation);
            annotation.position = bbox;
            this.updateCanvas();
            this.updateAnnotationsList();
            this.clearEditMode();
        } else {
            console.log('Annotation not found!');
        }
    }

    setEditingAnnotation(id) {
        this.editingAnnotation = id;
        
        // If in global edit mode, don't populate form automatically
        if (!this.globalEditMode) {
            this.selectedAnnotation = id;
            const annotation = this.findAnnotationById(id);
            if (annotation) {
                // Call the full edit method to populate the form
                this.editAnnotation(id);
                return;
            }
        }
        
        // Just set the editing state for dragging/resizing
        this.updateCanvas();
    }

    findAnnotationById(id) {
        return this.annotations.inputs.find(item => item.id === id);
    }

    editAnnotation(id) {
        const annotation = this.findAnnotationById(id);
        if (!annotation) return;

        this.editingAnnotation = id;
        this.selectedAnnotation = id;
        
        document.getElementById('inputName').value = annotation.name;
        document.getElementById('inputType').value = annotation.type || 'text';
        document.getElementById('inputLang').value = annotation.lang || 'eng';
        document.getElementById('editInputBtn').style.display = 'block';
        document.getElementById('cancelEditBtn').style.display = 'block';
        
        // Activate button group with animation
        const buttonGroup = document.querySelector('.button-group');
        if (buttonGroup) {
            buttonGroup.classList.add('active');
        }
        
        this.canvas.style.cursor = 'crosshair';
        this.updateCanvas();
        this.updateAnnotationsList();
        
        // Show edit status
        this.showStatusMessage(`Editing input: ${annotation.name}. Drag to move, drag corners/edges to resize, or click Update.`);
        
        console.log('Edit mode activated for:', id);
    }

    showStatusMessage(message) {
        const statusDiv = document.getElementById('statusMessage');
        if (statusDiv) {
            statusDiv.textContent = message;
            statusDiv.style.display = 'block';
        }
    }

    hideStatusMessage() {
        const statusDiv = document.getElementById('statusMessage');
        if (statusDiv) {
            statusDiv.style.display = 'none';
        }
    }

    updateAnnotation() {
        if (!this.editingAnnotation) return;

        const annotation = this.findAnnotationById(this.editingAnnotation);
        if (!annotation) return;

        const newName = document.getElementById('inputName').value.trim();
        const newType = document.getElementById('inputType').value;
        const newLang = document.getElementById('inputLang').value;
        
        if (newName) {
            annotation.name = newName;
            annotation.type = newType;
            annotation.lang = newLang;
            document.getElementById('inputName').value = '';
            document.getElementById('inputType').value = 'text';
            document.getElementById('inputLang').value = 'eng';
        }

        this.updateAnnotationsList();
        this.clearEditMode();
    }

    clearEditMode() {
        this.editingAnnotation = null;
        this.selectedAnnotation = null;
        
        // Reset drag/resize state
        this.isDragging = false;
        this.isResizing = false;
        this.dragTarget = null;
        this.resizeHandle = null;
        this.originalBbox = null;
        
        document.getElementById('editInputBtn').style.display = 'none';
        document.getElementById('cancelEditBtn').style.display = 'none';
        
        // Deactivate button group with animation
        const buttonGroup = document.querySelector('.button-group');
        if (buttonGroup) {
            buttonGroup.classList.remove('active');
        }
        
        // Clear form fields
        document.getElementById('inputName').value = '';
        document.getElementById('inputType').value = 'text';
        document.getElementById('inputLang').value = 'eng';
        
        // Update visual state
        document.querySelectorAll('.annotation-item').forEach(item => {
            item.classList.remove('selected');
            item.classList.remove('editing');
        });
        this.updateCanvas();
        this.hideStatusMessage();
        
        console.log('Edit mode cleared');
    }

    generateId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2);
    }

    getAnnotationAtPoint(x, y) {
        // Check all annotations to see if point is inside any
        const allAnnotations = this.annotations.inputs.map(i => ({...i, type: 'input', bbox: i.position}));
        
        // Check from top to bottom (reverse order for proper layering)
        for (let i = allAnnotations.length - 1; i >= 0; i--) {
            const annotation = allAnnotations[i];
            if (this.isPointInBbox(x, y, annotation.bbox)) {
                return annotation;
            }
        }
        return null;
    }

    isPointInBbox(x, y, bbox) {
        return x >= bbox[0][0] && x <= bbox[1][0] && y >= bbox[0][1] && y <= bbox[1][1];
    }

    getResizeHandle(annotation, x, y) {
        const bbox = annotation.bbox;
        const handleSize = 8;
        
        // Check corners and edges
        const handles = {
            'nw': [bbox[0][0], bbox[0][1]], // top-left
            'ne': [bbox[1][0], bbox[0][1]], // top-right
            'sw': [bbox[0][0], bbox[1][1]], // bottom-left
            'se': [bbox[1][0], bbox[1][1]], // bottom-right
            'n': [(bbox[0][0] + bbox[1][0])/2, bbox[0][1]], // top
            's': [(bbox[0][0] + bbox[1][0])/2, bbox[1][1]], // bottom
            'w': [bbox[0][0], (bbox[0][1] + bbox[1][1])/2], // left
            'e': [bbox[1][0], (bbox[0][1] + bbox[1][1])/2]  // right
        };
        
        for (const [handle, pos] of Object.entries(handles)) {
            if (Math.abs(x - pos[0]) <= handleSize && Math.abs(y - pos[1]) <= handleSize) {
                return handle;
            }
        }
        
        return null;
    }

    startDrag(annotation, x, y) {
        this.isDragging = true;
        this.dragTarget = annotation;
        this.dragStartX = x;
        this.dragStartY = y;
        this.originalBbox = JSON.parse(JSON.stringify(annotation.bbox));
        this.canvas.style.cursor = 'move';
    }

    updateDrag(x, y) {
        if (!this.isDragging || !this.dragTarget) return;
        
        const deltaX = x - this.dragStartX;
        const deltaY = y - this.dragStartY;
        
        const newBbox = [
            [this.originalBbox[0][0] + deltaX, this.originalBbox[0][1] + deltaY],
            [this.originalBbox[1][0] + deltaX, this.originalBbox[1][1] + deltaY]
        ];
        
        // Update the annotation
        this.updateAnnotationBbox(this.dragTarget, newBbox);
        this.updateCanvas();
    }

    endDrag() {
        this.isDragging = false;
        this.dragTarget = null;
        this.originalBbox = null;
        this.updateCursor();
    }

    startResize(annotation, handle, x, y) {
        this.isResizing = true;
        this.dragTarget = annotation;
        this.resizeHandle = handle;
        this.dragStartX = x;
        this.dragStartY = y;
        this.originalBbox = JSON.parse(JSON.stringify(annotation.bbox));
        this.updateCursor();
    }

    updateResize(x, y) {
        if (!this.isResizing || !this.dragTarget) return;
        
        const deltaX = x - this.dragStartX;
        const deltaY = y - this.dragStartY;
        let newBbox = JSON.parse(JSON.stringify(this.originalBbox));
        
        // Update bbox based on resize handle
        switch (this.resizeHandle) {
            case 'nw':
                newBbox[0][0] += deltaX;
                newBbox[0][1] += deltaY;
                break;
            case 'ne':
                newBbox[1][0] += deltaX;
                newBbox[0][1] += deltaY;
                break;
            case 'sw':
                newBbox[0][0] += deltaX;
                newBbox[1][1] += deltaY;
                break;
            case 'se':
                newBbox[1][0] += deltaX;
                newBbox[1][1] += deltaY;
                break;
            case 'n':
                newBbox[0][1] += deltaY;
                break;
            case 's':
                newBbox[1][1] += deltaY;
                break;
            case 'w':
                newBbox[0][0] += deltaX;
                break;
            case 'e':
                newBbox[1][0] += deltaX;
                break;
        }
        
        // Ensure valid bbox (min size and correct order)
        if (newBbox[1][0] - newBbox[0][0] < 10) return;
        if (newBbox[1][1] - newBbox[0][1] < 10) return;
        
        this.updateAnnotationBbox(this.dragTarget, newBbox);
        this.updateCanvas();
    }

    endResize() {
        this.isResizing = false;
        this.dragTarget = null;
        this.resizeHandle = null;
        this.originalBbox = null;
        this.updateCursor();
    }

    updateAnnotationBbox(annotation, newBbox) {
        // Find and update the actual annotation object
        const target = this.annotations.inputs.find(i => i.id === annotation.id);
        if (target) target.position = newBbox;
        
        // Update the annotation object for immediate feedback
        annotation.bbox = newBbox;
    }

    updateCursor(x, y) {
        if (!this.editingAnnotation) {
            this.canvas.style.cursor = 'crosshair';
            return;
        }
        
        if (x !== undefined && y !== undefined) {
            const annotation = this.getAnnotationAtPoint(x, y);
            if (annotation && annotation.id === this.editingAnnotation) {
                const handle = this.getResizeHandle(annotation, x, y);
                if (handle) {
                    const cursors = {
                        'nw': 'nw-resize', 'ne': 'ne-resize',
                        'sw': 'sw-resize', 'se': 'se-resize',
                        'n': 'n-resize', 's': 's-resize',
                        'w': 'w-resize', 'e': 'e-resize'
                    };
                    this.canvas.style.cursor = cursors[handle];
                } else {
                    this.canvas.style.cursor = 'move';
                }
            } else {
                this.canvas.style.cursor = 'crosshair';
            }
        } else {
            this.canvas.style.cursor = 'crosshair';
        }
    }

    getTypeDisplayName(type) {
        const typeMap = {
            'text': 'Text',
            'textarea': 'Text Area',
            'address': 'Address',
            'name': 'Name',
            'number': 'Number',
            'date': 'Date',
            'email': 'Email',
            'phone': 'Phone',
            'checkbox': 'Checkbox',
            'radio': 'Radio',
            'select': 'Select',
            'currency': 'Currency',
            'percentage': 'Percentage',
            'id': 'ID',
            'signature': 'Signature'
        };
        return typeMap[type] || type;
    }

    getLangDisplayName(lang) {
        const langMap = {
            'eng': 'EN',
            'ara': 'عر'
        };
        return langMap[lang] || 'EN';
    }

    updateCanvas() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        // Draw background image
        if (this.backgroundImage.src) {
            this.ctx.drawImage(this.backgroundImage, 0, 0);
        }
        
        // Draw annotations
        this.drawAnnotations();
    }

    drawAnnotations() {
        // Draw inputs
        this.annotations.inputs.forEach(input => {
            const isSelected = input.id === this.selectedAnnotation;
            const isEditing = input.id === this.editingAnnotation;
            const isGlobalEditHighlight = this.globalEditMode && !isEditing;
            
            const isArabic = input.lang === 'ara';
            const isEnglish = input.lang === 'eng';
            let className = 'input-box';
            
            if (isArabic) {
                className += '-arabic';
            } else if (isEnglish) {
                className += '-english';
            }
            
            this.drawRect(input.position, className, isSelected, isEditing, isGlobalEditHighlight);
        });
        
        // Add editing indicator and resize handles
        if (this.editingAnnotation) {
            const editingAnnotation = this.findAnnotationById(this.editingAnnotation);
            if (editingAnnotation) {
                const bbox = editingAnnotation.position;
                this.drawEditingIndicator(bbox);
                this.drawResizeHandles(bbox);
            }
        }
    }

    drawEditingIndicator(bbox) {
        this.ctx.strokeStyle = '#ff0000';
        this.ctx.lineWidth = 3;
        this.ctx.setLineDash([10, 5]);
        
        const x = bbox[0][0];
        const y = bbox[0][1];
        const width = bbox[1][0] - bbox[0][0];
        const height = bbox[1][1] - bbox[0][1];
        
        this.ctx.strokeRect(x, y, width, height);
        this.ctx.setLineDash([]);
    }

    drawResizeHandles(bbox) {
        const handleSize = 8;
        const handles = [
            [bbox[0][0], bbox[0][1]], // top-left
            [bbox[1][0], bbox[0][1]], // top-right
            [bbox[0][0], bbox[1][1]], // bottom-left
            [bbox[1][0], bbox[1][1]], // bottom-right
            [(bbox[0][0] + bbox[1][0])/2, bbox[0][1]], // top
            [(bbox[0][0] + bbox[1][0])/2, bbox[1][1]], // bottom
            [bbox[0][0], (bbox[0][1] + bbox[1][1])/2], // left
            [bbox[1][0], (bbox[0][1] + bbox[1][1])/2]  // right
        ];
        
        this.ctx.fillStyle = '#ff0000';
        this.ctx.strokeStyle = '#ffffff';
        this.ctx.lineWidth = 1;
        this.ctx.setLineDash([]);
        
        handles.forEach(([x, y]) => {
            this.ctx.fillRect(x - handleSize/2, y - handleSize/2, handleSize, handleSize);
            this.ctx.strokeRect(x - handleSize/2, y - handleSize/2, handleSize, handleSize);
        });
    }

    drawRect(bbox, className, isSelected, isEditing, isGlobalEditHighlight) {
        const styles = {
            'section-box': { stroke: '#ff6b35', fill: 'rgba(255, 107, 53, 0.1)', width: 3 },
            'label-box': { stroke: '#4ecdc4', fill: 'rgba(78, 205, 196, 0.1)', width: 2 },
            'input-box': { stroke: '#45b7d1', fill: 'rgba(69, 183, 209, 0.1)', width: 2 },
            'input-box-arabic': { stroke: '#28a745', fill: 'rgba(40, 167, 69, 0.1)', width: 2 },
            'input-box-english': { stroke: '#dc3545', fill: 'rgba(220, 53, 69, 0.1)', width: 2 }
        };
        
        const style = styles[className] || styles['input-box'];
        
        // Set stroke color based on state
        if (isEditing) {
            this.ctx.strokeStyle = '#ff0000'; // Red for currently editing
            this.ctx.lineWidth = style.width + 2;
        } else if (isGlobalEditHighlight) {
            this.ctx.strokeStyle = this.lightenColor(style.stroke, 0.3); // Lighter color for global edit mode
            this.ctx.lineWidth = style.width + 1;
        } else if (isSelected) {
            this.ctx.strokeStyle = style.stroke;
            this.ctx.lineWidth = style.width + 2;
        } else {
            this.ctx.strokeStyle = style.stroke;
            this.ctx.lineWidth = style.width;
        }
        
        this.ctx.fillStyle = style.fill;
        this.ctx.setLineDash([]);
        
        const x = bbox[0][0];
        const y = bbox[0][1];
        const width = bbox[1][0] - bbox[0][0];
        const height = bbox[1][1] - bbox[0][1];
        
        this.ctx.fillRect(x, y, width, height);
        this.ctx.strokeRect(x, y, width, height);
        
        // Add language indicator for text fields
        if (className.includes('arabic') || className.includes('english')) {
            const indicator = className.includes('arabic') ? 'عر' : 'EN';
            this.ctx.fillStyle = style.stroke;
            this.ctx.font = '12px Arial';
            this.ctx.fillText(indicator, x + 2, y + 14);
        }
    }

    lightenColor(color, amount) {
        // Simple color lightening function
        const usePound = color[0] === '#';
        const col = usePound ? color.slice(1) : color;
        const num = parseInt(col, 16);
        let r = (num >> 16) + amount * 255;
        let g = (num >> 8 & 0x00FF) + amount * 255;
        let b = (num & 0x0000FF) + amount * 255;
        r = r > 255 ? 255 : r < 0 ? 0 : r;
        g = g > 255 ? 255 : g < 0 ? 0 : g;
        b = b > 255 ? 255 : b < 0 ? 0 : b;
        return (usePound ? '#' : '') + (g | (b << 8) | (r << 16)).toString(16).padStart(6, '0');
    }

    updateAnnotationsList() {
        const container = document.getElementById('annotationsList');
        container.innerHTML = '';
        
        // Add inputs
        this.annotations.inputs.forEach(input => {
            const typeDisplay = this.getTypeDisplayName(input.type || 'text');
            const langDisplay = this.getLangDisplayName(input.lang);
            const displayName = `${input.name} (${typeDisplay} ${langDisplay})`;
            const item = this.createAnnotationListItem('Input', displayName, input.position, input.id);
            if (this.editingAnnotation === input.id) {
                item.classList.add('editing');
            }
            
            // Add language-specific styling
            if (input.lang === 'ara') {
                item.querySelector('.type').classList.add('arabic');
            } else if (input.lang === 'eng') {
                item.querySelector('.type').classList.add('english');
            }
            
            container.appendChild(item);
        });
    }

    createAnnotationListItem(type, name, bbox, id) {
        const item = document.createElement('div');
        item.className = 'annotation-item';
        item.innerHTML = `
            <div class="type">${type}</div>
            <div class="name">${name}</div>
            <div class="coords">[${Math.round(bbox[0][0])}, ${Math.round(bbox[0][1])}] → [${Math.round(bbox[1][0])}, ${Math.round(bbox[1][1])}]</div>
            <button class="delete-btn" data-id="${id}">×</button>
            <button class="edit-item-btn" data-id="${id}">Edit</button>
        `;
        
        // Add event listeners for the buttons
        const deleteBtn = item.querySelector('.delete-btn');
        const editBtn = item.querySelector('.edit-item-btn');
        
        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.deleteAnnotation(id);
        });
        
        editBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.editAnnotation(id);
        });
        
        item.addEventListener('click', (e) => {
            if (!e.target.classList.contains('delete-btn') && !e.target.classList.contains('edit-item-btn')) {
                this.selectAnnotation(id);
            }
        });
        
        return item;
    }

    selectAnnotation(id) {
        // Don't change selection when in edit mode
        if (this.editingAnnotation) return;
        
        this.selectedAnnotation = this.selectedAnnotation === id ? null : id;
        
        // Update visual selection
        document.querySelectorAll('.annotation-item').forEach(item => item.classList.remove('selected'));
        if (this.selectedAnnotation && event && event.target) {
            const targetItem = event.target.closest('.annotation-item');
            if (targetItem) {
                targetItem.classList.add('selected');
            }
        }
        
        this.updateCanvas();
    }

    deleteAnnotation(id) {
        // Remove from inputs array
        this.annotations.inputs = this.annotations.inputs.filter(i => i.id !== id);
        
        if (this.selectedAnnotation === id) {
            this.selectedAnnotation = null;
        }
        
        this.updateCanvas();
        this.updateAnnotationsList();
    }



    exportJSON() {
        const templateName = document.getElementById('templateName').value.trim();
        const documentLanguage = document.getElementById('documentLanguage').value;
        const numberOfPages = parseInt(document.getElementById('numberOfPages').value) || 0;
        
        // Validate required fields
        if (!templateName) {
            alert('Please enter a template name before exporting.');
            return;
        }
        
        if (!numberOfPages || numberOfPages < 1) {
            alert('Please enter a valid number of pages before exporting.');
            return;
        }
        
        // Calculate overall bounding box
        const allBoxes = this.annotations.inputs.map(i => i.position);
        
        let overallBbox = [[0, 0], [0, 0]];
        if (allBoxes.length > 0) {
            const minX = Math.min(...allBoxes.map(b => b[0][0]));
            const minY = Math.min(...allBoxes.map(b => b[0][1]));
            const maxX = Math.max(...allBoxes.map(b => b[1][0]));
            const maxY = Math.max(...allBoxes.map(b => b[1][1]));
            overallBbox = [[minX, minY], [maxX, maxY]];
        }
        
        const output = {
            templateName: templateName,
            documentLanguage: documentLanguage,
            numberOfPages: numberOfPages,
            boundingBox: overallBbox,
            inputs: this.annotations.inputs.map(input => ({
                name: input.name,
                type: input.type,
                lang: input.lang,
                position: input.position
            }))
        };
        
        // Download JSON file
        const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `annotation_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
    }

    clearAll() {
        if (confirm('Are you sure you want to clear all annotations?')) {
            this.annotations = { inputs: [] };
            this.selectedAnnotation = null;
            this.clearEditMode();
            this.updateCanvas();
            this.updateAnnotationsList();
        }
    }
}

// Initialize the tool
const tool = new AnnotationTool();
