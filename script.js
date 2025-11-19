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
        
        // Step management
        this.currentStep = 1; // 1 = setup, 2 = annotation
        this.projectSetup = {
            templateName: '',
            documentLanguage: 'eng',
            numberOfPages: 1
        };
        
        this.setupEventListeners();
        this.updateCanvas();
        this.initializeStepManagement();
    }

    toggleGlobalEditMode(isEnabled) {
        this.globalEditMode = isEnabled !== undefined ? isEnabled : !this.globalEditMode;
        if (!this.globalEditMode) {
            // Clear all editing states when edit mode is disabled
            this.clearEditMode();
        }
        this.canvas.style.cursor = this.globalEditMode ? 'pointer' : 'crosshair';
        this.updateCanvas();
    }

    // Step Management Methods
    initializeStepManagement() {
        this.currentStep = 1;
        this.showStep1();
    }

    validateStep1() {
        const templateName = document.getElementById('sidebarTemplateName').value.trim();
        const documentLanguage = document.getElementById('sidebarDocumentLanguage').value;
        const numberOfPages = document.getElementById('sidebarNumberOfPages').value;

        if (!templateName) {
            alert('Please enter a template name');
            return false;
        }

        if (!numberOfPages || numberOfPages < 1) {
            alert('Please enter a valid number of pages');
            return false;
        }

        return true;
    }

    goToStep2() {
        if (!this.validateStep1()) {
            return;
        }

        // Save the setup data
        this.projectSetup.templateName = document.getElementById('sidebarTemplateName').value.trim();
        this.projectSetup.documentLanguage = document.getElementById('sidebarDocumentLanguage').value;
        this.projectSetup.numberOfPages = parseInt(document.getElementById('sidebarNumberOfPages').value);

        this.currentStep = 2;
        this.showStep2();
    }

    goToStep1() {
        this.currentStep = 1;
        this.showStep1();
    }

    showStep1() {
        document.getElementById('setupPanel').style.display = 'block';
        document.getElementById('editModePanel').style.display = 'none';
        document.getElementById('propertiesPanel').style.display = 'none';
    }

    showStep2() {
        document.getElementById('setupPanel').style.display = 'none';
        document.getElementById('editModePanel').style.display = 'block';
        document.getElementById('propertiesPanel').style.display = 'block';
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

        // Step management buttons
        document.getElementById('nextStepBtn').addEventListener('click', () => this.goToStep2());
        document.getElementById('backToSetupBtn').addEventListener('click', () => this.goToStep1());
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
        
        // Validate file type
        if (!file.name.toLowerCase().endsWith('.json')) {
            this.showStatusMessage('Please select a valid JSON file', 'error');
            return;
        }
        
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const jsonData = JSON.parse(e.target.result);
                
                // Validate JSON structure
                if (!this.validateJSONStructure(jsonData)) {
                    this.showStatusMessage('Invalid JSON format. Please check the file structure.', 'error');
                    return;
                }
                
                this.loadFromJSON(jsonData);
            } catch (error) {
                console.error('JSON Import Error:', error);
                this.showStatusMessage('Error reading JSON file: Invalid format', 'error');
            }
        };
        
        reader.onerror = () => {
            this.showStatusMessage('Error reading file. Please try again.', 'error');
        };
        
        reader.readAsText(file);
    }

    validateJSONStructure(jsonData) {
        // Check if it's an object
        if (typeof jsonData !== 'object' || jsonData === null) {
            return false;
        }
        
        // Check for required fields
        const requiredFields = ['templateName', 'documentLanguage', 'numberOfPages'];
        for (const field of requiredFields) {
            if (!(field in jsonData)) {
                console.warn(`Missing required field: ${field}`);
                // Allow missing fields but log warning
            }
        }
        
        // Validate inputs array if present
        if (jsonData.inputs) {
            if (!Array.isArray(jsonData.inputs)) {
                return false;
            }
            
            // Validate each input
            for (const input of jsonData.inputs) {
                if (!input.name || !input.position) {
                    console.warn('Invalid input structure:', input);
                    return false;
                }
                
                // Validate position structure - support both formats
                if (Array.isArray(input.position)) {
                    // Array format: [[x1, y1], [x2, y2]] - this is the expected format
                    if (input.position.length !== 2 || 
                        !Array.isArray(input.position[0]) || 
                        !Array.isArray(input.position[1]) ||
                        input.position[0].length !== 2 || 
                        input.position[1].length !== 2 ||
                        typeof input.position[0][0] !== 'number' ||
                        typeof input.position[0][1] !== 'number' ||
                        typeof input.position[1][0] !== 'number' ||
                        typeof input.position[1][1] !== 'number') {
                        console.warn('Invalid array position structure:', input.position);
                        return false;
                    }
                } else if (typeof input.position === 'object' && input.position !== null) {
                    // Object format: {x, y, width, height} - legacy support
                    if (typeof input.position.x !== 'number' || 
                        typeof input.position.y !== 'number' || 
                        typeof input.position.width !== 'number' || 
                        typeof input.position.height !== 'number') {
                        console.warn('Invalid object position structure:', input.position);
                        return false;
                    }
                } else {
                    console.warn('Invalid position structure:', input.position);
                    return false;
                }
            }
        }
        
        return true;
    }

    loadFromJSON(jsonData) {
        // Clear existing annotations
        this.annotations = { inputs: [] };
        
        // Set sidebar form properties (updated field IDs)
        document.getElementById('sidebarTemplateName').value = jsonData.templateName || '';
        document.getElementById('sidebarDocumentLanguage').value = jsonData.documentLanguage || 'eng';
        document.getElementById('sidebarNumberOfPages').value = jsonData.numberOfPages || 1;
        
        // Update internal project setup object
        this.projectSetup = {
            templateName: jsonData.templateName || '',
            documentLanguage: jsonData.documentLanguage || 'eng',
            numberOfPages: jsonData.numberOfPages || 1
        };
        
        // Process inputs
        if (jsonData.inputs) {
            jsonData.inputs.forEach(input => {
                let position = input.position;
                
                // Convert object format to array format if needed
                if (typeof position === 'object' && !Array.isArray(position) && position !== null) {
                    // Convert {x, y, width, height} to [[x, y], [x+width, y+height]]
                    position = [
                        [position.x, position.y],
                        [position.x + position.width, position.y + position.height]
                    ];
                }
                
                const inputAnnotation = {
                    id: this.generateId(),
                    name: input.name,
                    type: input.type || 'text',
                    lang: input.lang || 'eng',
                    position: position
                };
                this.annotations.inputs.push(inputAnnotation);
            });
        }
        
        // If we have annotations, automatically go to step 2
        if (jsonData.inputs && jsonData.inputs.length > 0) {
            this.currentStep = 2;
            this.showStep2();
        } else {
            // Stay on step 1 if no annotations
            this.currentStep = 1;
            this.showStep1();
        }
        
        this.updateCanvas();
        this.updateAnnotationsList();
        this.clearEditMode();
        
        // Show success message
        const message = `Successfully imported ${jsonData.inputs ? jsonData.inputs.length : 0} annotations`;
        this.showStatusMessage(message, 'success');
        
        // Clear file input to allow re-importing the same file
        const fileInput = document.getElementById('jsonInput');
        if (fileInput) {
            fileInput.value = '';
        }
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
        
        // Check if we're in individual edit mode (editingAnnotation is set)
        if (this.editingAnnotation) {
            const clickedAnnotation = this.getAnnotationAtPoint(pos.x, pos.y);
            
            // If clicking on the annotation being edited, handle move/resize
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
            } else {
                // If clicking outside the annotation being edited, start redrawing it
                this.startDrawing(e);
                return;
            }
        }
        
        // Default drawing behavior (only if not in edit mode and not in global edit mode)
        if (!this.globalEditMode && !this.editingAnnotation) {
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

    showStatusMessage(message, type = 'info') {
        const statusDiv = document.getElementById('statusMessage');
        if (statusDiv) {
            statusDiv.textContent = message;
            statusDiv.style.display = 'block';
            
            // Remove existing type classes
            statusDiv.classList.remove('success', 'error', 'info');
            // Add new type class
            statusDiv.classList.add(type);
            
            // Auto-hide success messages after 3 seconds
            if (type === 'success') {
                setTimeout(() => {
                    this.hideStatusMessage();
                }, 3000);
            }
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
        // If edit mode is disabled, always show crosshair for drawing
        if (!this.globalEditMode && !this.editingAnnotation) {
            this.canvas.style.cursor = 'crosshair';
            return;
        }
        
        // If no individual editing annotation, show appropriate cursor
        if (!this.editingAnnotation) {
            this.canvas.style.cursor = this.globalEditMode ? 'pointer' : 'crosshair';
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
                this.canvas.style.cursor = this.globalEditMode ? 'pointer' : 'crosshair';
            }
        } else {
            this.canvas.style.cursor = this.globalEditMode ? 'pointer' : 'crosshair';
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



    async exportJSON() {
        // Use projectSetup data if available, otherwise use sidebar inputs
        let templateName, documentLanguage, numberOfPages;
        
        if (this.currentStep === 2) {
            // Step 2: Use saved projectSetup data
            templateName = this.projectSetup.templateName;
            documentLanguage = this.projectSetup.documentLanguage;
            numberOfPages = this.projectSetup.numberOfPages;
        } else {
            // Step 1: Get data from sidebar inputs
            templateName = document.getElementById('sidebarTemplateName').value.trim();
            documentLanguage = document.getElementById('sidebarDocumentLanguage').value;
            numberOfPages = parseInt(document.getElementById('sidebarNumberOfPages').value) || 0;
        }
        
        // Validate required fields
        if (!templateName) {
            alert('Please complete the project setup before exporting.');
            return;
        }
        
        if (!numberOfPages || numberOfPages < 1) {
            alert('Please enter a valid number of pages before exporting.');
            return;
        }
        
        const output = {
            templateName: templateName,
            documentLanguage: documentLanguage,
            numberOfPages: numberOfPages,
            inputs: this.annotations.inputs.map(input => ({
                name: input.name,
                type: input.type,
                lang: input.lang,
                position: input.position
            }))
        };
        
        try {
            // Show loading message
            this.showStatusMessage('Exporting data...', 'info');
            
            // Send data to FastAPI server
            const response = await fetch('http://localhost:8001/export', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(output)
            });
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const result = await response.json();
            
            if (result.success) {
                this.showStatusMessage(`✓ ${result.message}`, 'success');
                console.log('Export successful:', result);
            } else {
                throw new Error(result.message || 'Export failed');
            }
            
        } catch (error) {
            console.error('Export error:', error);
            this.showStatusMessage(`✗ Export failed: ${error.message}`, 'error');
            
            // Fallback to client-side download if API is not available
            if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
                const confirmed = confirm('API server is not available. Would you like to download the JSON file instead?');
                if (confirmed) {
                    this.downloadJSONFallback(output);
                }
            }
        }
    }
    
    downloadJSONFallback(output) {
        // Fallback method to download JSON file client-side
        const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `annotation_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        this.showStatusMessage('✓ JSON file downloaded locally', 'success');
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
