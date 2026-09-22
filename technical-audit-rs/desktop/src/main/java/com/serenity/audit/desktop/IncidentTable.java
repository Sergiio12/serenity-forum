package com.serenity.audit.desktop;

import java.awt.Component;
import java.awt.Font;
import java.util.ArrayList;
import java.util.List;
import javax.swing.JLabel;
import javax.swing.JTable;
import javax.swing.ListSelectionModel;
import javax.swing.table.AbstractTableModel;
import javax.swing.table.DefaultTableCellRenderer;
import javax.swing.table.TableColumn;

/**
 * La tabla de incidentes: modelo y pintado por nivel.
 */
public final class IncidentTable extends JTable {

    private static final long serialVersionUID = 1L;
    private static final String[] COLUMNS = {"Hora", "Nivel", "Fuente", "HTTP", "Mensaje", "Ruta", "Host", "Actor"};
    private static final int[] WIDTHS = {78, 58, 130, 70, 380, 200, 90, 90};
    private static final int COL_TIME = 0;
    private static final int COL_LEVEL = 1;
    private static final int COL_HTTP = 3;
    private static final int COL_PATH = 5;

    /** Modelo de solo lectura sobre la página actual. */
    public static final class Model extends AbstractTableModel {
        private static final long serialVersionUID = 1L;
        private final transient List<com.serenity.audit.desktop.Model.Incident> rows = new ArrayList<>();

        /**
         * Sustituye la página.
         *
         * @param items los incidentes
         */
        public void setRows(List<com.serenity.audit.desktop.Model.Incident> items) {
            rows.clear();
            rows.addAll(items);
            fireTableDataChanged();
        }

        /**
         * El incidente de una fila.
         *
         * @param row índice de fila del modelo
         * @return el incidente
         */
        public com.serenity.audit.desktop.Model.Incident at(int row) {
            return rows.get(row);
        }

        /**
         * Busca la fila de un incidente por identificador.
         *
         * @param id identificador
         * @return la fila o -1
         */
        public int rowOf(long id) {
            for (int i = 0; i < rows.size(); i++) {
                if (rows.get(i).id() == id) {
                    return i;
                }
            }
            return -1;
        }

        @Override
        public int getRowCount() {
            return rows.size();
        }

        @Override
        public int getColumnCount() {
            return COLUMNS.length;
        }

        @Override
        public String getColumnName(int column) {
            return COLUMNS[column];
        }

        @Override
        public Object getValueAt(int row, int column) {
            com.serenity.audit.desktop.Model.Incident i = rows.get(row);
            return switch (column) {
                case COL_TIME -> TimeRange.clock(i.createdAt());
                case COL_LEVEL -> i.level();
                case 2 -> i.source();
                case COL_HTTP -> i.httpStatus() == null ? "" : i.httpStatus().toString();
                case 4 -> i.message();
                case COL_PATH -> i.path() == null ? ""
                        : (i.httpMethod() == null ? "" : i.httpMethod() + " ") + i.path();
                case 6 -> i.host() == null ? "" : i.host();
                default -> i.actor() == null ? "" : i.actor();
            };
        }
    }

    private final Model model = new Model();

    /** Crea la tabla vacía con su modelo y sus anchos. */
    public IncidentTable() {
        setModel(model);
        setSelectionMode(ListSelectionModel.SINGLE_SELECTION);
        setAutoCreateColumnsFromModel(false);
        setRowHeight(24);
        setFillsViewportHeight(true);
        setShowGrid(false);
        setIntercellSpacing(new java.awt.Dimension(0, 0));
        setBackground(Theme.BG);
        setForeground(Theme.FG);
        setSelectionBackground(Theme.BG4);
        setSelectionForeground(Theme.FG);
        getTableHeader().setReorderingAllowed(false);
        getTableHeader().setFont(Theme.TITLE);
        getTableHeader().setForeground(Theme.FG3);
        for (int i = 0; i < COLUMNS.length; i++) {
            TableColumn column = getColumnModel().getColumn(i);
            column.setPreferredWidth(WIDTHS[i]);
            column.setCellRenderer(new Renderer());
        }
        setAutoResizeMode(AUTO_RESIZE_LAST_COLUMN);
        getColumnModel().getColumn(4).setPreferredWidth(WIDTHS[4]);
    }

    /**
     * El modelo tipado.
     *
     * @return el modelo
     */
    public Model rows() {
        return model;
    }

    /**
     * El incidente seleccionado, o {@code null}.
     *
     * @return el incidente
     */
    public com.serenity.audit.desktop.Model.Incident selected() {
        int row = getSelectedRow();
        return row < 0 ? null : model.at(convertRowIndexToModel(row));
    }

    /** Pintado: color de nivel, HTTP por familia, resueltos atenuados y filas alternas. */
    private static final class Renderer extends DefaultTableCellRenderer {
        private static final long serialVersionUID = 1L;

        @Override
        public Component getTableCellRendererComponent(JTable table, Object value, boolean isSelected,
                                                       boolean hasFocus, int row, int column) {
            JLabel label = (JLabel) super.getTableCellRendererComponent(table, value, isSelected, false, row, column);
            com.serenity.audit.desktop.Model.Incident incident = ((IncidentTable) table).model.at(row);
            label.setBorder(javax.swing.BorderFactory.createEmptyBorder(0, 8, 0, 8));
            label.setBackground(isSelected ? Theme.BG4 : row % 2 == 0 ? Theme.BG : Theme.BG2);
            label.setFont(column == COL_TIME || column == COL_HTTP || column == COL_PATH ? Theme.MONO : Theme.BASE);
            label.setForeground(incident.resolved() ? Theme.FG3 : Theme.FG);
            if (column == COL_LEVEL) {
                label.setForeground(incident.resolved() ? Theme.FG3 : Theme.level(incident.level()));
                label.setFont(Theme.SMALL.deriveFont(Font.BOLD));
            } else if (column == COL_HTTP && incident.httpStatus() != null) {
                label.setForeground(incident.resolved() ? Theme.FG3 : Theme.status(incident.httpStatus()));
            } else if (column == COL_TIME) {
                label.setForeground(Theme.FG2);
            }
            label.setToolTipText(value == null || value.toString().isEmpty() ? null : value.toString());
            return label;
        }
    }
}
